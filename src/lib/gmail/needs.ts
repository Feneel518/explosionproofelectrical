import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma/db";

export type ThreadLinks = { all: string[]; orders: string[]; hidden: Record<"QUOTATION" | "ORDER", string[]> };
/** Conversations that already have a quotation or an order that still exists, and suggestions the user hid. */
export async function linkedThreadIds(userId: string): Promise<ThreadLinks> {
  const [links, dismissed] = await Promise.all([
    prisma.gmailThreadLink.findMany({ where: { userId, OR: [{ quotation: { deletedAt: null } }, { salesOrder: { deletedAt: null } }] }, select: { threadId: true, salesOrder: { select: { deletedAt: true } } } }),
    prisma.gmailDraftPreparation.findMany({ where: { userId, status: "DISMISSED" }, select: { threadId: true, kind: true } }),
  ]);
  const hidden = (kind: string) => dismissed.filter(row => row.kind === kind).map(row => row.threadId);
  return { all: [...new Set(links.map(link => link.threadId))], orders: [...new Set(links.filter(link => link.salesOrder?.deletedAt === null).map(link => link.threadId))],
    hidden: { QUOTATION: hidden("QUOTATION"), ORDER: hidden("ORDER") } };
}

/** Older unlinked mail was usually handled outside this list, so only the last 30 days ask for attention. */
export function needsWhere(kind: "QUOTATION" | "ORDER", links: ThreadLinks): Prisma.GmailNotificationWhereInput {
  return { category: kind === "QUOTATION" ? "ENQUIRY" : "PURCHASE_ORDER", status: { not: "DONE" }, receivedAt: { gte: new Date(Date.now() - 30 * 86_400_000) }, threadId: { notIn: [...(kind === "QUOTATION" ? links.all : links.orders), ...links.hidden[kind]] } };
}

/** What still needs a quotation or an order, for each of the user's mailboxes. */
export async function countNeeds(userId: string) {
  const links = await linkedThreadIds(userId);
  const [quotation, order] = await Promise.all((["QUOTATION", "ORDER"] as const).map(async kind => {
    const rows = await prisma.gmailNotification.groupBy({ by: ["connectionId"], where: { userId, ...needsWhere(kind, links) }, _count: { _all: true } });
    return new Map(rows.map(row => [row.connectionId, row._count._all]));
  }));
  return { quotation, order };
}
