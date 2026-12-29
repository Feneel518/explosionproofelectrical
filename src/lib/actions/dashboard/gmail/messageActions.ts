"use server";

import { requireAuth } from "@/lib/check/requireAuth";
import { prisma } from "@/lib/prisma/db";
import { gmailAccess } from "@/lib/gmail/access";
import { getGmailConversationContent, importedMessage, type GmailConversationContent } from "@/lib/gmail/conversation";
import { GmailApiError } from "@/lib/gmail/google";
import { getThreadHeaders, replyDefaults } from "@/lib/gmail/compose";
import { Prisma, type GmailNotification } from "@prisma/client";
import { z } from "zod";
import { draftKindFor, mailCategories } from "@/lib/gmail/category";
import { needsWhere, linkedThreadIds as openThreadLinks } from "@/lib/gmail/needs";

const inboxFilters = z.object({
  /** One connected mailbox, or all of them. */
  mailbox: z.union([z.literal("ALL"), z.string().uuid()]).default("ALL"),
  search: z.string().trim().max(250).default(""), sender: z.string().trim().max(250).default(""),
  read: z.enum(["ALL", "UNREAD", "READ"]).default("ALL"),
  status: z.enum(["ALL", "NEW", "IN_PROGRESS", "DONE"]).default("ALL"),
  attachment: z.boolean().default(false), starred: z.boolean().default(false),
  linked: z.enum(["ALL", "LINKED", "UNLINKED"]).default("ALL"),
  salesView: z.enum(["ALL", "QUOTATION", "ORDER"]).default("ALL"),
  category: z.enum(["ALL", ...mailCategories]).default("ALL"),
  /** Recent mail still waiting for a quotation or an order. */
  needs: z.enum(["ALL", "QUOTATION", "ORDER"]).default("ALL"),
  from: z.string().max(10).default(""), to: z.string().max(10).default(""),
  page: z.number().int().min(1).max(100_000).default(1),
});
export type InboxFilters = z.input<typeof inboxFilters>;

function subjectMatches(phrases: string[]): Prisma.GmailNotificationWhereInput {
  return { OR: phrases.map(phrase => ({ subject: { contains: phrase, mode: "insensitive" } })) };
}

// Only for mail that has not been tagged yet.
const orderSubjects = subjectMatches(["purchase order", "purchase doc", "sales order", "order confirmation"]);
const quotationSubjects = subjectMatches(["quotation", "quote request", "request for quote", "rfq", "enquiry", "inquiry"]);

function filterDate(value: string, end = false) {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Invalid date filter.");
  const date = new Date(`${value}T00:00:00+05:30`);
  if (!Number.isFinite(date.getTime()) || new Date(date.getTime() + 19_800_000).toISOString().slice(0, 10) !== value) throw new Error("Invalid date filter.");
  return end ? new Date(date.getTime() + 86_400_000) : date;
}

export async function listGmailMessagesAction(input: InboxFilters = {}) {
  const { user } = await requireAuth();
  const filters = inboxFilters.parse(input);
  const threadLinks = filters.linked !== "ALL" || filters.salesView !== "ALL" || filters.needs !== "ALL" ? await openThreadLinks(user.id) : { all: [], orders: [], hidden: { QUOTATION: [], ORDER: [] } };
  const linkedThreadIds = threadLinks.all, orderThreadIds = threadLinks.orders;
  const tagged = (categories: string[], subjects: Prisma.GmailNotificationWhereInput): Prisma.GmailNotificationWhereInput => ({ OR: [{ category: { in: categories } }, { category: null, ...subjects }] });
  const salesView: Prisma.GmailNotificationWhereInput = filters.salesView === "ORDER"
    ? { OR: [{ threadId: { in: orderThreadIds } }, { AND: [{ threadId: { notIn: linkedThreadIds } }, tagged(["PURCHASE_ORDER", "ORDER_UPDATE"], orderSubjects)] }] }
    : filters.salesView === "QUOTATION"
      ? { threadId: { notIn: orderThreadIds }, OR: [{ threadId: { in: linkedThreadIds } }, tagged(["ENQUIRY", "QUOTATION_REPLY"], { AND: [quotationSubjects, { NOT: orderSubjects }] })] }
      : {};
  const where: Prisma.GmailNotificationWhereInput = {
    userId: user.id,
    ...(filters.mailbox !== "ALL" ? { connectionId: filters.mailbox } : {}),
    ...(filters.search ? { OR: ["subject", "sender", "snippet", "bodyText", "internalNote"].map(field => ({ [field]: { contains: filters.search, mode: "insensitive" } })) } : {}),
    ...(filters.sender ? { sender: { contains: filters.sender, mode: "insensitive" } } : {}),
    ...(filters.read !== "ALL" ? { readAt: filters.read === "UNREAD" ? null : { not: null } } : {}),
    ...(filters.status !== "ALL" ? { status: filters.status } : {}),
    ...(filters.attachment ? { hasAttachments: true } : {}),
    ...(filters.starred ? { starred: true } : {}),
    ...(filters.linked === "LINKED" ? { threadId: { in: linkedThreadIds } } : filters.linked === "UNLINKED" ? { threadId: { notIn: linkedThreadIds } } : {}),
    ...(filters.category !== "ALL" ? { category: filters.category } : {}),
    AND: [salesView, ...(filters.needs !== "ALL" ? [needsWhere(filters.needs, threadLinks)] : [])],
    ...(filters.from || filters.to ? { receivedAt: { gte: filterDate(filters.from), lt: filterDate(filters.to, true) } } : {}),
  };
  const pageSize = 30;
  const [rows, total, unindexed] = await Promise.all([
    prisma.gmailNotification.findMany({ where, orderBy: [{ receivedAt: "desc" }, { id: "desc" }], skip: (filters.page - 1) * pageSize, take: pageSize, select: {
      id: true, connectionId: true, threadId: true, subject: true, sender: true, snippet: true, receivedAt: true, readAt: true, hasAttachments: true, starred: true, status: true, category: true,
    } }),
    prisma.gmailNotification.count({ where }),
    prisma.gmailNotification.count({ where: { userId: user.id, contentIndexedAt: null } }),
  ]);
  const threadIds = [...new Set(rows.map(row => row.threadId))];
  const [links, drafts] = await Promise.all([
    prisma.gmailThreadLink.findMany({ where: { userId: user.id, threadId: { in: threadIds } }, select: {
      connectionId: true, threadId: true, quotation: { select: { quoteFy: true, quoteNo: true, deletedAt: true } }, salesOrder: { select: { orderFy: true, orderNo: true, deletedAt: true } },
    } }),
    prisma.gmailDraftPreparation.findMany({ where: { userId: user.id, threadId: { in: threadIds } }, select: { connectionId: true, threadId: true, kind: true, status: true, itemCount: true } }),
  ]);
  return { total, pageSize, unindexed, messages: rows.map(row => {
    const rowLinks = links.filter(link => link.connectionId === row.connectionId && link.threadId === row.threadId);
    const hasOrder = rowLinks.some(link => link.salesOrder && !link.salesOrder.deletedAt), hasQuotation = rowLinks.some(link => link.quotation && !link.quotation.deletedAt);
    const kind = draftKindFor(row.category);
    // Suggest only what is missing: an order email may already have its quotation linked.
    const suggest = row.status !== "DONE" && kind && !hasOrder && !(kind === "QUOTATION" && hasQuotation) ? kind : null;
    const draft = suggest ? drafts.find(item => item.connectionId === row.connectionId && item.threadId === row.threadId && item.kind === suggest) : undefined;
    return { ...row, mailboxId: row.connectionId, receivedAt: row.receivedAt.toISOString(), read: !!row.readAt,
      suggest: suggest && draft?.status !== "DISMISSED" ? { kind: suggest, ready: draft?.status === "READY" ? draft.itemCount : 0, reading: draft?.status === "PROCESSING" } : null,
      links: rowLinks.flatMap(link => link.quotation && !link.quotation.deletedAt ? [`Quote ${link.quotation.quoteFy}/${link.quotation.quoteNo}`] : link.salesOrder && !link.salesOrder.deletedAt ? [`Order ${link.salesOrder.orderFy}/${link.salesOrder.orderNo}`] : []),
    };
  }) };
}
export type InboxPageData = Awaited<ReturnType<typeof listGmailMessagesAction>>;

const conversationState = (notification: GmailNotification, email: string) => ({
  id: notification.id, email, mailboxId: notification.connectionId, threadId: notification.threadId, subject: notification.subject, starred: notification.starred,
  status: notification.status, category: notification.category, internalNote: notification.internalNote || "",
});
// The sanitized document is what the reader shows, so the second copy of the HTML is not sent to the browser.
const readerContent = (content: GmailConversationContent) => ({ ...content, messages: content.messages.map(message => ({ ...message, bodyHtml: "" })) });

async function savedConversation(userId: string, id: string) {
  const found = await prisma.gmailNotification.findFirst({ where: { id: z.string().uuid().parse(id), userId }, include: { connection: { select: { email: true, connectedAt: true } } } });
  if (!found) throw new Error("Email not found.");
  const { connection, ...notification } = found;
  const cache = await prisma.gmailConversationCache.findUnique({ where: { connectionId_threadId: { connectionId: notification.connectionId, threadId: notification.threadId } } });
  const valid = cache && cache.fetchedAt >= connection.connectedAt ? cache : null;
  return { notification, connection, saved: valid ? valid.content as unknown as GmailConversationContent : undefined, savedAt: valid?.fetchedAt.getTime() ?? 0 };
}

/** What is already stored for a conversation. Never contacts Gmail and never marks it as read. */
export async function getSavedGmailConversationAction(id: string): Promise<GmailConversation | null> {
  const { user } = await requireAuth();
  const { notification, connection, saved } = await savedConversation(user.id, id);
  if (saved) return { ...conversationState(notification, connection.email), ...readerContent(saved), partial: false };
  if (!notification.contentIndexedAt) return null;
  return { ...conversationState(notification, connection.email), warning: null, omitted: 0, messages: [importedMessage(notification)], partial: true };
}

export async function getGmailConversationAction(id: string, beforeMessageId?: string, forceRefresh = false) {
  const { user } = await requireAuth();
  z.boolean().parse(forceRefresh);
  if (beforeMessageId) z.string().max(200).parse(beforeMessageId);
  const { notification, connection, saved, savedAt } = await savedConversation(user.id, id);
  const fresh = saved && !beforeMessageId && !forceRefresh && Date.now() - savedAt < 120_000;
  let content = saved!;
  if (!fresh) {
    const load = async () => getGmailConversationContent((await gmailAccess(user.id, notification.connectionId)).accessToken, notification, beforeMessageId, saved);
    // A reused access token can be revoked early; one retry asks Google for a new one.
    content = await load().catch(error => { if (error instanceof GmailApiError && error.status === 401) return load(); throw error; });
    if (!await prisma.gmailConnection.count({ where: { id: notification.connectionId, connectedAt: connection.connectedAt } })) throw new Error("Mailbox changed. Reload the inbox.");
  }
  const original = content.messages.find(message => message.messageId === notification.messageId);
  await Promise.all([
    !fresh && !beforeMessageId && !content.warning && JSON.stringify(content).length < 2_000_000 ? prisma.$transaction(async tx => {
      if (!await tx.gmailConnection.count({ where: { id: notification.connectionId, connectedAt: connection.connectedAt } })) return;
      await tx.gmailConversationCache.upsert({ where: { connectionId_threadId: { connectionId: notification.connectionId, threadId: notification.threadId } }, create: { userId: user.id, connectionId: notification.connectionId, threadId: notification.threadId, content: content as Prisma.InputJsonValue }, update: { content: content as Prisma.InputJsonValue, fetchedAt: new Date() } });
    }) : null,
    fresh && notification.readAt ? null : prisma.gmailNotification.updateMany({ where: { id, userId: user.id }, data: { readAt: notification.readAt || new Date(), ...(original && !content.warning ? {
      bodyText: original.bodyText, snippet: original.snippet, hasAttachments: original.hasAttachments, contentIndexedAt: new Date(),
    } : {}) } }),
  ]);
  return { ...conversationState(notification, connection.email), ...readerContent(content), partial: false };
}
export type GmailConversation = Awaited<ReturnType<typeof getGmailConversationAction>>;

export async function updateGmailMessageAction(id: string, input: { starred?: boolean; status?: "NEW" | "IN_PROGRESS" | "DONE"; internalNote?: string; read?: boolean }) {
  const { user } = await requireAuth();
  const patch = z.object({ starred: z.boolean().optional(), status: z.enum(["NEW", "IN_PROGRESS", "DONE"]).optional(), internalNote: z.string().trim().max(10_000).optional(), read: z.boolean().optional() }).strict().parse(input);
  const { read, ...values } = patch;
  await prisma.gmailNotification.updateMany({ where: { id: z.string().uuid().parse(id), userId: user.id }, data: { ...values, ...(read !== undefined ? { readAt: read ? new Date() : null } : {}) } });
}

export type GmailBulkPatch = { starred?: boolean; status?: "NEW" | "IN_PROGRESS" | "DONE"; read?: boolean };

/** Local inbox state only: Gmail labels are never changed. */
export async function updateGmailMessagesAction(ids: string[], input: GmailBulkPatch) {
  const { user } = await requireAuth();
  const list = z.array(z.string().uuid()).min(1).max(100).parse(ids);
  const { read, ...values } = z.object({ starred: z.boolean().optional(), status: z.enum(["NEW", "IN_PROGRESS", "DONE"]).optional(), read: z.boolean().optional() }).strict().parse(input);
  const result = await prisma.gmailNotification.updateMany({ where: { id: { in: list }, userId: user.id }, data: { ...values, ...(read !== undefined ? { readAt: read ? new Date() : null } : {}) } });
  return result.count;
}

/** Prefilled recipients and subject for a reply, reply-all or forward, like Gmail's composer. */
export async function getGmailReplyDefaultsAction(id: string, messageId: string, mode: "REPLY" | "REPLY_ALL" | "FORWARD") {
  const { user } = await requireAuth();
  z.enum(["REPLY", "REPLY_ALL", "FORWARD"]).parse(mode);
  const notification = await prisma.gmailNotification.findFirst({ where: { id: z.string().uuid().parse(id), userId: user.id }, select: { threadId: true, connectionId: true } });
  if (!notification) throw new Error("Email not found.");
  const access = await gmailAccess(user.id, notification.connectionId);
  const headers = await getThreadHeaders(access.accessToken, z.string().regex(/^[a-zA-Z0-9_-]{1,200}$/).parse(messageId), notification.threadId);
  return replyDefaults(headers, mode, access.email);
}
