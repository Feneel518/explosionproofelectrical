import { prisma } from "@/lib/prisma/db";
import { classifyMail } from "./category";

/** Tags mail that has no tag yet, newest first. A tag chosen by a person is never replaced. */
export async function tagMail(connectionId: string, take = 400) {
  const connection = await prisma.gmailConnection.findUnique({ where: { id: connectionId }, select: { email: true } });
  if (!connection) return 0;
  const rows = await prisma.gmailNotification.findMany({ where: { connectionId, category: null, contentIndexedAt: { not: null } }, orderBy: { receivedAt: "desc" }, take,
    select: { id: true, threadId: true, subject: true, sender: true, bodyText: true, snippet: true } });
  if (!rows.length) return 0;
  const quotes = await prisma.gmailThreadLink.findMany({ where: { connectionId, threadId: { in: [...new Set(rows.map(row => row.threadId))] }, quotation: { deletedAt: null, status: { not: "DRAFT" } } }, select: { threadId: true } });
  const quoted = new Set(quotes.map(link => link.threadId));
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    const category = classifyMail({ subject: row.subject, sender: row.sender, body: row.bodyText || row.snippet || "", mailbox: connection.email, quoted: quoted.has(row.threadId) });
    groups.set(category, [...(groups.get(category) || []), row.id]);
  }
  for (const [category, ids] of groups) await prisma.gmailNotification.updateMany({ where: { id: { in: ids }, connectionId, categorySetByUser: false }, data: { category } });
  return rows.length;
}
