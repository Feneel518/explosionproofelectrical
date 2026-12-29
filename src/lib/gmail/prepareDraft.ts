import { Prisma, type GmailNotification } from "@prisma/client";
import { prisma } from "@/lib/prisma/db";
import { gmailAccess } from "./access";
import { getGmailAttachmentMessage, listGmailPdfs } from "./attachments";
import { draftKindFor, newestText } from "./category";
import { loadProductIndex, matchReadItems, type DraftKind, type PreparedDraft } from "./draftItems";
import { findGmailCustomers } from "./findCustomer";
import { gmailGet, GmailApiError } from "./google";
import { flattenParts, type GmailMessage } from "./mime";
import { extractMailItems, OrderPdfError, type MailImage } from "./orderPdf";
import type { ExtractedOrderPdf } from "./orderPdfSchema";
import { readGmailOrderPdf } from "./pdfImport";

const LEASE = 6 * 60_000;
const recentDays = 14;
type Reading = { source: string; output: ExtractedOrderPdf };

/** Small pictures are logos and signatures; an enquiry sheet or photo is larger. */
async function mailImages(accessToken: string, message: GmailMessage): Promise<MailImage[]> {
  const parts = flattenParts(message.payload).filter(part => /^image\/(?:png|jpeg|webp)$/.test(part.mimeType || "") && part.body?.attachmentId && (part.body.size || 0) > 40_000 && (part.body.size || 0) < 5_000_000)
    .sort((a, b) => (b.body?.size || 0) - (a.body?.size || 0)).slice(0, 3);
  return Promise.all(parts.map(async part => {
    const body = await gmailGet<{ data: string }>(accessToken, `messages/${encodeURIComponent(message.id)}/attachments/${encodeURIComponent(part.body!.attachmentId!)}`);
    return { filename: part.filename || "Picture", mediaType: part.mimeType!, bytes: Buffer.from(body.data, "base64url") };
  }));
}

async function readMail(userId: string, kind: DraftKind, message: GmailNotification, automatic: boolean, deadline: number): Promise<{ reading: Reading | null; problem: string | null }> {
  // A reminder rarely carries the files again, so earlier emails in the conversation are read too.
  const earlier = await prisma.gmailNotification.findMany({ where: { connectionId: message.connectionId, threadId: message.threadId, id: { not: message.id }, hasAttachments: true, receivedAt: { lt: message.receivedAt } }, orderBy: { receivedAt: "desc" }, take: 2 });
  const { accessToken } = await gmailAccess(userId, message.connectionId);
  let problem: string | null = null;
  let current: GmailMessage | null = null;

  const fromPdfs = async (): Promise<Reading | null> => {
    for (const mail of [message, ...earlier]) {
      const source = mail.id === message.id && current ? current : await getGmailAttachmentMessage(accessToken, mail.messageId).catch(error => { if (error instanceof GmailApiError && error.status === 404) return null; throw error; });
      if (!source) continue;
      if (mail.id === message.id) current = source;
      const pdfs = listGmailPdfs(source).filter(pdf => pdf.size <= 12 * 1024 * 1024).sort((a, b) => Number(orderFile.test(b.filename)) - Number(orderFile.test(a.filename))).slice(0, 3);
      for (const pdf of pdfs) {
        if (Date.now() > deadline) return null;
        const result = await readGmailOrderPdf(userId, { id: mail.id, messageId: mail.messageId, partId: pdf.partId }, automatic ? 20 : 30);
        if (result.ok) return { source: result.filename, output: result.extraction };
        problem = result.error;
      }
    }
    return null;
  };
  const fromText = async (): Promise<Reading | null> => {
    if (Date.now() > deadline) return null;
    current ??= await getGmailAttachmentMessage(accessToken, message.messageId).catch(() => null);
    const images = current ? await mailImages(accessToken, current).catch(() => []) : [];
    if (!images.length && newestText(message.bodyText || "").length < 15 && (message.bodyText || "").length < 60) return null;
    const output = await extractMailItems({ subject: message.subject, sender: message.sender, text: message.bodyText || message.snippet || "", images });
    return output ? { source: "Email", output } : null;
  };
  const reading = kind === "ORDER" ? await fromPdfs() ?? await fromText() : await fromText() ?? await fromPdfs();
  return { reading, problem };
}
const orderFile = /\bp\.?o\b|purchase|order|rfq|enquir|inquir|\d{6,}/i;

/** Reads one email's items and matches them to the catalogue. Never creates a quotation or an order. */
export async function prepareGmailDraft(userId: string, notificationId: string, kind: DraftKind, { automatic = false, deadline = Date.now() + 150_000 } = {}) {
  const message = await prisma.gmailNotification.findFirst({ where: { id: notificationId, userId } });
  if (!message) throw new Error("Email not found.");
  const { connectionId } = message;
  const key = { connectionId_threadId_kind: { connectionId, threadId: message.threadId, kind } };
  const row = await prisma.gmailDraftPreparation.upsert({ where: key, create: { userId, connectionId, threadId: message.threadId, kind, notificationId }, update: {} });
  const now = new Date(), leaseUntil = new Date(now.getTime() + LEASE);
  const claimed = await prisma.gmailDraftPreparation.updateMany({ where: { id: row.id, OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] },
    data: { status: "PROCESSING", leaseUntil, notificationId, error: null, attempts: row.notificationId === notificationId ? { increment: 1 } : 1 } });
  if (!claimed.count) return "PROCESSING" as const;
  const finish = async (data: Prisma.GmailDraftPreparationUpdateManyMutationInput) => { await prisma.gmailDraftPreparation.updateMany({ where: { id: row.id, leaseUntil }, data: { ...data, leaseUntil: null } }); };
  try {
    const { reading, problem } = await readMail(userId, kind, message, automatic, deadline);
    if (!reading) {
      const busy = Date.now() > deadline || /later|busy|already being read|wait a minute/i.test(problem || "");
      await finish({ status: busy ? "FAILED" : "NO_ITEMS", itemCount: 0, result: Prisma.DbNull, error: busy ? problem || "Reading took too long. Try again." : problem });
      return busy ? "FAILED" as const : "NO_ITEMS" as const;
    }
    const customers = await findGmailCustomers(prisma, message);
    const index = await loadProductIndex(prisma, customers.length === 1 ? customers[0].id : null);
    const { output, source } = reading;
    const result: PreparedDraft = { poNumber: output.poNumber, poDate: output.poDate, buyerName: output.buyerName, currency: output.currency, warnings: output.warnings, sources: [source], items: matchReadItems(output.items, source, index) };
    await finish({ status: "READY", itemCount: result.items.length, result: result as unknown as Prisma.InputJsonValue, error: null });
    return "READY" as const;
  } catch (error) {
    await finish({ status: "FAILED", error: error instanceof OrderPdfError || error instanceof GmailApiError ? error.message : "The items could not be read. Try again." });
    if (!(error instanceof OrderPdfError || error instanceof GmailApiError)) console.error("Draft preparation failed", error instanceof Error ? error.name : "unknown");
    return "FAILED" as const;
  }
}

/** A short nudge repeats an earlier request, so its items do not need reading again. */
export function repeatsRequest(message: Pick<GmailNotification, "subject" | "bodyText" | "snippet">) {
  if (!/^\s*(?:re|fwd?|aw)\s*:/i.test(message.subject)) return false;
  const text = newestText(message.bodyText || message.snippet || "");
  return text.length < 160 || /\bremind(?:er|ing)?\b|awaiting|waiting for/i.test(text.slice(0, 200));
}

/** Prepares new enquiries and orders in the background, only for mailboxes whose owner turned this on. */
export async function prepareRecentDrafts(connectionId: string, { limit, startBefore }: { limit: number; startBefore: number }) {
  const connection = await prisma.gmailConnection.findUnique({ where: { id: connectionId }, select: { userId: true, autoPrepareDrafts: true } });
  if (!connection?.autoPrepareDrafts) return 0;
  const since = new Date(Date.now() - recentDays * 86_400_000);
  const today = await prisma.gmailDraftPreparation.count({ where: { connectionId, updatedAt: { gte: new Date(Date.now() - 86_400_000) }, attempts: { gt: 0 } } });
  if (today >= 100) return 0;
  const messages = await prisma.gmailNotification.findMany({ where: { connectionId, receivedAt: { gte: since }, status: { not: "DONE" }, category: { in: ["ENQUIRY", "PURCHASE_ORDER"] }, contentIndexedAt: { not: null } }, orderBy: { receivedAt: "desc" }, take: 80,
    select: { id: true, threadId: true, category: true, subject: true, bodyText: true, snippet: true } });
  const threads = [...new Set(messages.map(message => message.threadId))];
  const [links, existing] = await Promise.all([
    prisma.gmailThreadLink.findMany({ where: { connectionId, threadId: { in: threads }, OR: [{ quotation: { deletedAt: null } }, { salesOrder: { deletedAt: null } }] }, select: { threadId: true, salesOrderId: true } }),
    prisma.gmailDraftPreparation.findMany({ where: { connectionId, threadId: { in: threads } }, select: { threadId: true, kind: true, notificationId: true, status: true, attempts: true, updatedAt: true } }),
  ]);
  const done = new Set<string>();
  let started = 0;
  for (const message of messages) {
    if (started >= limit || Date.now() > startBefore) break;
    const kind = draftKindFor(message.category)!;
    const key = message.threadId + kind;
    if (done.has(key)) continue;
    done.add(key);
    if (links.some(link => link.threadId === message.threadId && (kind === "QUOTATION" || link.salesOrderId))) continue;
    const row = existing.find(item => item.threadId === message.threadId && item.kind === kind);
    if (row && row.notificationId === message.id) {
      const retry = row.status === "PENDING" || (row.status === "FAILED" && row.attempts < 3 && Date.now() - row.updatedAt.getTime() > 20 * 60_000) || (row.status === "PROCESSING" && Date.now() - row.updatedAt.getTime() > LEASE);
      if (!retry) continue;
    } else if (row && (row.status === "DISMISSED" || (row.status === "READY" && repeatsRequest(message)))) continue;
    started++;
    await prepareGmailDraft(connection.userId, message.id, kind, { automatic: true, deadline: startBefore + 60_000 });
  }
  return started;
}
