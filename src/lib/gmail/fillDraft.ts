import type { Prisma } from "@prisma/client";
import { draftItems, loadVariantItems, type DraftKind, type PreparedDraft } from "./draftItems";

type Db = Prisma.TransactionClient;

export async function readyPreparation(db: Pick<Db, "gmailDraftPreparation">, connectionId: string, threadId: string, kind: DraftKind) {
  const row = await db.gmailDraftPreparation.findUnique({ where: { connectionId_threadId_kind: { connectionId, threadId, kind } }, select: { status: true, result: true } });
  return row?.status === "READY" && row.result ? row.result as unknown as PreparedDraft : null;
}

const companyKey = (name: string) => name.normalize("NFKC").toLowerCase().replace(/^m\/?s\.?\s+/, "").replace(/\b(?:private|pvt|limited|ltd|llp|co|company|inc)\b/g, " ").replace(/[^\p{L}\p{N}]+/gu, "");
/** The one customer whose name matches the company printed on the order. Two matches count as none. */
export async function findBuyer(db: Pick<Db, "customer">, buyerName: string) {
  const key = companyKey(buyerName);
  const word = buyerName.replace(/^m\/?s\.?\s+/i, "").match(/[\p{L}\p{N}]{3,}/u)?.[0];
  if (key.length < 4 || !word) return null;
  const candidates = await db.customer.findMany({ where: { deletedAt: null, companyName: { contains: word, mode: "insensitive" } }, take: 200 });
  const matches = candidates.filter(customer => companyKey(customer.companyName) === key);
  return matches.length === 1 ? matches[0] : null;
}

const poDate = (prepared: PreparedDraft) => {
  const date = prepared.poDate && /^\d{4}-\d{2}-\d{2}$/.test(prepared.poDate) ? new Date(`${prepared.poDate}T00:00:00.000Z`) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
};

/** Puts the prepared items in a draft that is still empty. Lines someone already entered are never replaced. */
export async function fillPreparedDraft(tx: Db, kind: DraftKind, id: string, prepared: PreparedDraft, userId: string) {
  const select = { status: true, draftData: true, draftVersion: true } as const;
  const record = kind === "QUOTATION" ? await tx.quotation.findUniqueOrThrow({ where: { id }, select }) : await tx.salesOrder.findUniqueOrThrow({ where: { id }, select });
  const draft = record.draftData as { header?: Record<string, unknown>; items?: unknown[] } | null;
  if (record.status !== "DRAFT" || draft?.items?.length) return false;
  const variants = await loadVariantItems(tx, [...new Set(prepared.items.flatMap(item => item.variantId ? [item.variantId] : []))]);
  const items = draftItems(kind, prepared, variants);
  const date = poDate(prepared);
  const header = { ...draft?.header, ...(kind === "ORDER" ? { poNumber: prepared.poNumber, poDate: date?.toISOString() ?? null } : {}) };
  const data = { draftData: { header, items } as unknown as Prisma.InputJsonValue, draftVersion: { increment: 1 }, updatedById: userId };
  const where = { id, status: "DRAFT" as const, draftVersion: record.draftVersion };
  const updated = kind === "QUOTATION" ? await tx.quotation.updateMany({ where, data }) : await tx.salesOrder.updateMany({ where, data: { ...data, poNumber: prepared.poNumber, poDate: date } });
  return updated.count > 0;
}

/** An order made from a quotation keeps the quoted items and prices; the customer's PO number is added to it. */
export async function setOrderReference(db: Pick<Db, "salesOrder">, id: string, prepared: PreparedDraft, userId: string) {
  if (!prepared.poNumber) return;
  const order = await db.salesOrder.findUnique({ where: { id }, select: { draftData: true, draftVersion: true } });
  const draft = order?.draftData as { header?: Record<string, unknown>; items?: Record<string, unknown>[] } | null;
  if (!order || !draft || draft.header?.poNumber) return;
  const date = poDate(prepared);
  await db.salesOrder.updateMany({ where: { id, status: "DRAFT", draftVersion: order.draftVersion }, data: { poNumber: prepared.poNumber, poDate: date, draftVersion: { increment: 1 }, updatedById: userId,
    draftData: { header: { ...draft.header, poNumber: prepared.poNumber, poDate: date?.toISOString() ?? null }, items: draft.items ?? [] } as unknown as Prisma.InputJsonValue } });
}
