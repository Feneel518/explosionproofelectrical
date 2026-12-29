"use server";

import { z } from "zod";
import { requireAuth } from "@/lib/check/requireAuth";
import { requirePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { draftKindFor, mailCategories, type MailCategory } from "@/lib/gmail/category";
import { loadVariantItems, type DraftKind, type PreparedDraft } from "@/lib/gmail/draftItems";
import { prepareGmailDraft } from "@/lib/gmail/prepareDraft";
import { mailSearchHints } from "@/lib/gmail/suggestions";
import { consumeSubmissionLimit, SubmissionLimitError } from "@/lib/security/submissionLimit";
import { formatFinancialDocumentNumber } from "@/lib/helpers/globalHelpers/financialYear";

const draftKind = z.enum(["QUOTATION", "ORDER"]);

const poKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
/** An order already entered with this customer's PO number, so it is linked rather than entered twice. */
async function orderWithPo(poNumbers: string[]) {
  const numbers = [...new Set(poNumbers)].filter(number => poKey(number).length >= 5).slice(0, 6);
  if (!numbers.length) return null;
  const orders = await prisma.salesOrder.findMany({ where: { deletedAt: null, status: { not: "CANCELLED" }, OR: numbers.map(number => ({ poNumber: { contains: number.match(/[a-z0-9]{4,}/gi)?.sort((a, b) => b.length - a.length)[0] || number, mode: "insensitive" as const } })) },
    select: { id: true, orderFy: true, orderNo: true, poNumber: true, clientName: true, clientNameSnapshot: true }, orderBy: { createdAt: "desc" }, take: 50 });
  // "4830002544 / 2100" and "4830002544" are the same order; short numbers must match in full.
  const same = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 8 && (a.startsWith(b) || b.startsWith(a)));
  const order = orders.find(item => item.poNumber && numbers.some(number => same(poKey(item.poNumber!), poKey(number))));
  return order ? { id: order.id, label: `Order ${formatFinancialDocumentNumber(order.orderFy, order.orderNo)}`, customer: order.clientNameSnapshot || order.clientName || "Customer", poNumber: order.poNumber } : null;
}

export async function getGmailDraftSuggestionAction(id: string) {
  const { user } = await requirePermission("sales.read");
  const message = await prisma.gmailNotification.findFirst({ where: { id: z.string().uuid().parse(id), userId: user.id }, select: { threadId: true, connectionId: true, category: true, status: true, subject: true, sender: true, bodyText: true } });
  if (!message) throw new Error("Email not found.");
  const [links, rows, connection] = await Promise.all([
    prisma.gmailThreadLink.findMany({ where: { connectionId: message.connectionId, threadId: message.threadId }, select: {
      quotation: { select: { quoteFy: true, quoteNo: true, status: true, deletedAt: true, convertedToOrderAt: true } }, salesOrder: { select: { deletedAt: true } },
    } }),
    prisma.gmailDraftPreparation.findMany({ where: { connectionId: message.connectionId, threadId: message.threadId } }),
    prisma.gmailConnection.findUnique({ where: { id: message.connectionId }, select: { autoPrepareDrafts: true } }),
  ]);
  const quotations = links.flatMap(link => link.quotation && !link.quotation.deletedAt ? [link.quotation] : []);
  const hasOrder = links.some(link => link.salesOrder && !link.salesOrder.deletedAt);
  const suggested = draftKindFor(message.category);
  const kind = hasOrder || (suggested === "QUOTATION" && quotations.length) ? null : suggested;
  const open = quotations.filter(quotation => !quotation.convertedToOrderAt && ["READY", "SENT", "FOLLOWUP"].includes(quotation.status));
  const row = kind ? rows.find(item => item.kind === kind) : undefined;
  const prepared = row?.status === "READY" ? row.result as unknown as PreparedDraft : null;
  const hints = kind === "ORDER" ? mailSearchHints(message.subject, message.sender, message.bodyText || "").poNumbers : [];
  return {
    kind, autoPrepare: connection?.autoPrepareDrafts ?? null,
    state: !row ? "NONE" as const : row.status as "PENDING" | "PROCESSING" | "READY" | "NO_ITEMS" | "FAILED" | "DISMISSED",
    error: row?.error ?? null,
    // With one open quotation, the order copies its agreed items and prices.
    fromQuotation: kind === "ORDER" && open.length === 1 ? `Quotation ${formatFinancialDocumentNumber(open[0].quoteFy, open[0].quoteNo)}` : null,
    existingOrder: kind === "ORDER" ? await orderWithPo([...(prepared?.poNumber ? [prepared.poNumber] : []), ...hints]) : null,
    draft: prepared ? { poNumber: prepared.poNumber, buyerName: prepared.buyerName, currency: prepared.currency, warnings: prepared.warnings.slice(0, 5), source: prepared.sources.join(", "),
      items: prepared.items.map(item => ({ text: item.title, quantity: item.quantity, unit: item.unit, unitPrice: kind === "ORDER" ? item.unitPrice : null, product: item.variantId ? item.options.find(option => option.variantId === item.variantId)?.label ?? null : null, choices: item.options.length, needsReview: item.needsReview })) } : null,
  };
}
export type GmailDraftSuggestion = Awaited<ReturnType<typeof getGmailDraftSuggestionAction>>;

/** Reads the items when the user asks, whatever the automatic setting is. */
export async function prepareGmailDraftAction(id: string, kind: DraftKind) {
  const { user } = await requirePermission("sales.write");
  z.string().uuid().parse(id); draftKind.parse(kind);
  try {
    await consumeSubmissionLimit("gmail-prepare", user.id, 40, 3600);
    await prepareGmailDraft(user.id, id, kind);
  } catch (error) {
    if (!(error instanceof SubmissionLimitError)) throw error;
    return { ...await getGmailDraftSuggestionAction(id), state: "FAILED" as const, error: "You have read many emails this hour. Try again later, or start an empty draft." };
  }
  return getGmailDraftSuggestionAction(id);
}

export async function setGmailCategoryAction(id: string, category: MailCategory) {
  const { user } = await requireAuth();
  const value = z.enum(mailCategories).parse(category);
  const changed = await prisma.gmailNotification.updateMany({ where: { id: z.string().uuid().parse(id), userId: user.id }, data: { category: value, categorySetByUser: true } });
  if (!changed.count) throw new Error("Email not found.");
}

/** Hides a suggestion the user does not want for this conversation. */
export async function dismissGmailDraftAction(id: string, kind: DraftKind) {
  const { user } = await requirePermission("sales.write");
  draftKind.parse(kind);
  const message = await prisma.gmailNotification.findFirst({ where: { id: z.string().uuid().parse(id), userId: user.id }, select: { id: true, threadId: true, connectionId: true } });
  if (!message) throw new Error("Email not found.");
  await prisma.gmailDraftPreparation.upsert({ where: { connectionId_threadId_kind: { connectionId: message.connectionId, threadId: message.threadId, kind } },
    create: { userId: user.id, connectionId: message.connectionId, threadId: message.threadId, kind, notificationId: message.id, status: "DISMISSED" }, update: { status: "DISMISSED", leaseUntil: null } });
}

/** Full catalogue details for a product chosen from a line's alternatives. */
export async function getDraftVariantAction(variantId: string) {
  await requirePermission("master.read");
  return (await loadVariantItems(prisma, [z.string().uuid().parse(variantId)])).get(variantId) ?? null;
}
