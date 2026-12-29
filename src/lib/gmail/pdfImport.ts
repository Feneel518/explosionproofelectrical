import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma/db";
import { getGmailAttachment, gmailAttachmentRequest, GmailAttachmentError, type GmailAttachmentRequest } from "./attachments";
import { GmailApiError } from "./google";
import { extractOrderPdf, OrderPdfError } from "./orderPdf";
import { extractedOrderPdfSchema } from "./orderPdfSchema";

/** Reads a PDF once and keeps the reading. Automatic reads stop early so people can still read their own PDFs. */
export async function readGmailOrderPdf(userId: string, request: GmailAttachmentRequest, hourlyLimit = 30) {
  const input = gmailAttachmentRequest.parse(request);
  const notification = await prisma.gmailNotification.findFirst({ where: { id: input.id, userId: userId }, select: { id: true, threadId: true, connectionId: true } });
  if (!notification) return { ok: false as const, error: "Email not found. Reload the inbox." };
  const key = { connectionId: notification.connectionId, messageId: input.messageId, partId: input.partId };
  const existing = await prisma.gmailPdfImport.findUnique({ where: { connectionId_messageId_partId: key } });
  if (existing?.threadId !== undefined && existing.threadId !== notification.threadId) return { ok: false as const, error: "This PDF belongs to a different conversation." };
  if (existing?.status === "READY") {
    const result = extractedOrderPdfSchema.safeParse(existing.result);
    if (result.success) return { ok: true as const, id: existing.id, filename: existing.filename, extraction: result.data };
    return { ok: false as const, error: "The saved PDF reading is outdated. Please enter the items manually." };
  }
  const now = new Date();
  if (existing?.status === "FAILED" && now.getTime() - existing.updatedAt.getTime() < 60_000) return { ok: false as const, error: `${existing.error || "The PDF could not be read."} Wait a minute before trying again.` };
  if (!existing && await prisma.gmailPdfImport.count({ where: { userId: userId, createdAt: { gte: new Date(now.getTime() - 3600_000) } } }) >= hourlyLimit) return { ok: false as const, error: "You have read 30 PDFs this hour. Please try again later." };
  const job = await prisma.gmailPdfImport.upsert({ where: { connectionId_messageId_partId: key }, create: { ...key, userId, notificationId: notification.id, threadId: notification.threadId, filename: "Order PDF" }, update: {} });
  const leaseUntil = new Date(now.getTime() + 5 * 60_000);
  const claimed = await prisma.gmailPdfImport.updateMany({ where: { id: job.id, userId: userId, status: { not: "READY" }, OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] }, data: { status: "PROCESSING", leaseUntil, error: null } });
  if (!claimed.count) return { ok: false as const, error: "This PDF is already being read. Try opening it again in a minute." };
  try {
    const source = await getGmailAttachment(userId, input, 12 * 1024 * 1024);
    if (source.mimeType !== "application/pdf" && !source.filename.toLowerCase().endsWith(".pdf")) throw new OrderPdfError("Choose a PDF attachment to extract order items.");
    const extraction = await extractOrderPdf(source.bytes, source.filename);
    const saved = await prisma.$transaction(async tx => {
      if (!await tx.gmailConnection.count({ where: { id: source.connectionId, connectedAt: source.connectedAt } })) return false;
      return (await tx.gmailPdfImport.updateMany({ where: { id: job.id, userId: userId, leaseUntil }, data: { status: "READY", filename: source.filename, result: extraction as Prisma.InputJsonValue, leaseUntil: null } })).count > 0;
    });
    if (!saved) return { ok: false as const, error: "Mailbox changed. Reload the inbox before reading this PDF." };
    return { ok: true as const, id: job.id, filename: source.filename, extraction };
  } catch (error) {
    const message = error instanceof OrderPdfError || error instanceof GmailAttachmentError || error instanceof GmailApiError ? error.message : "Could not read this PDF. Refresh the inbox and try again.";
    await prisma.gmailPdfImport.updateMany({ where: { id: job.id, userId: userId, leaseUntil }, data: { status: "FAILED", leaseUntil: null, error: message } });
    return { ok: false as const, error: message };
  }
}
