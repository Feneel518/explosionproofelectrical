import type { GmailNotification, Prisma } from "@prisma/client";
import { gmailCustomerDetails } from "./customerDetails";

type Message = Pick<GmailNotification, "userId" | "threadId" | "sender" | "bodyText" | "snippet">;

export async function findGmailCustomers(db: Pick<Prisma.TransactionClient, "customer" | "gmailNotification">, message: Message) {
  const active = { deletedAt: null };
  const saved = await db.gmailNotification.findFirst({
    where: { userId: message.userId, threadId: message.threadId, customer: { is: active } },
    select: { customer: true },
    orderBy: { receivedAt: "desc" },
  });
  if (saved?.customer) return [saved.customer];

  const { details, senderEmail, companyName } = gmailCustomerDetails(message.sender, message.bodyText || message.snippet || "");
  const exact = (value: string) => ({ equals: value, mode: "insensitive" as const });
  const emailAddresses = [...new Set([senderEmail, details.companyEmail].filter((email): email is string => Boolean(email)))];
  const identity: Prisma.CustomerWhereInput[] = emailAddresses.map(email => ({ companyEmail: exact(email) }));
  if (details.gstin) identity.push({ gstin: exact(details.gstin) });
  const orderBy = { companyName: "asc" as const };
  if (identity.length) {
    const exactMatches = await db.customer.findMany({ where: { ...active, OR: identity }, orderBy, take: 5 });
    if (exactMatches.length) return exactMatches;
  }

  const conversation = { userId: message.userId, threadId: message.threadId };
  const salesRecords: Prisma.CustomerWhereInput[] = [
    { quotations: { some: { deletedAt: null, gmailThreadLinks: { some: conversation } } } },
    { salesOrders: { some: { deletedAt: null, gmailThreadLinks: { some: conversation } } } },
  ];
  if (senderEmail) {
    const previousContact = { deletedAt: null, receivedFromEmail: exact(senderEmail) };
    salesRecords.push({ quotations: { some: previousContact } }, { salesOrders: { some: previousContact } });
  }
  if (companyName) salesRecords.push({ companyName: exact(companyName) });
  return db.customer.findMany({ where: { ...active, OR: salesRecords }, orderBy, take: 5 });
}
