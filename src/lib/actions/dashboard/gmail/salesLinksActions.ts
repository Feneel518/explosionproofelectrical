"use server";

import { requireAuth } from "@/lib/check/requireAuth";
import { requirePermission } from "@/lib/check/permissions";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { insertCustomer } from "@/lib/customers/insertCustomer";
import { prisma } from "@/lib/prisma/db";
import { createGmailSalesDraft } from "@/lib/gmail/salesDraft";
import { fillPreparedDraft, findBuyer, readyPreparation, setOrderReference } from "@/lib/gmail/fillDraft";
import { findGmailCustomers } from "@/lib/gmail/findCustomer";
import { gmailCustomerDetails } from "@/lib/gmail/customerDetails";
import { CustomerSchema, type CustomerSchemaRequest } from "@/lib/validators/dashboard/customers/CustomerValidator";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { linkSalesConversation } from "@/lib/gmail/salesConversation";
import { createDraftSalesOrderAction } from "@/lib/actions/dashboard/sales/order/createDraftSalesOrderAction";

const recordType = z.enum(["QUOTATION", "ORDER"]);
type RecordType = z.infer<typeof recordType>;

async function ownedNotification(userId: string, id: string) {
  const message = await prisma.gmailNotification.findFirst({ where: { id: z.string().uuid().parse(id), userId } });
  if (!message) throw new Error("Email not found.");
  return message;
}

export async function getGmailSalesLinksAction(id: string) {
  const { user } = await requirePermission("sales.read");
  const message = await ownedNotification(user.id, id);
  const links = await prisma.gmailThreadLink.findMany({ where: { connectionId: message.connectionId, threadId: message.threadId }, include: {
    quotation: { select: { id: true, quoteFy: true, quoteNo: true, clientName: true, status: true, deletedAt: true, nextFollowupAt: true, convertedToOrderAt: true } },
    salesOrder: { select: { id: true, orderFy: true, orderNo: true, clientName: true, status: true, deletedAt: true, poNumber: true, totalPendingQty: true, totalDispatchedQty: true } },
  }, orderBy: { createdAt: "asc" } });
  const matches = await findGmailCustomers(prisma, message);
  const customers = matches.map(({ id, companyName, city }) => ({ id, companyName, city }));
  const canCreateCustomer = hasPermission(user, "master.write") && customers.length === 0;
  const customerDetails = canCreateCustomer ? gmailCustomerDetails(message.sender, message.bodyText || message.snippet || "").details : null;
  return { customers, customerDetails, links: links.flatMap(link => {
    if (link.quotation && !link.quotation.deletedAt) return [{ id: link.id, recordId: link.quotation.id, nextFollowupAt: link.quotation.nextFollowupAt?.toISOString() || null, canCreateOrder: !link.quotation.convertedToOrderAt && ["READY", "SENT", "FOLLOWUP"].includes(link.quotation.status), tracking: "", kind: "QUOTATION" as RecordType, title: `Quotation ${link.quotation.quoteFy}/${link.quotation.quoteNo}`, subtitle: link.quotation.clientName || "Draft quotation", status: link.quotation.status as string, href: `/dashboard/sales/quotations/${link.quotation.id}${link.quotation.status === "DRAFT" ? "/edit" : ""}` }];
    if (link.salesOrder && !link.salesOrder.deletedAt) return [{ id: link.id, recordId: link.salesOrder.id, nextFollowupAt: null, canCreateOrder: false, tracking: `${link.salesOrder.poNumber ? `PO ${link.salesOrder.poNumber} · ` : ""}${link.salesOrder.totalDispatchedQty} dispatched · ${link.salesOrder.totalPendingQty} pending`, kind: "ORDER" as RecordType, title: `Order ${link.salesOrder.orderFy}/${link.salesOrder.orderNo}`, subtitle: link.salesOrder.clientName || "Draft sales order", status: link.salesOrder.status as string, href: `/dashboard/sales/orders/${link.salesOrder.id}${link.salesOrder.status === "DRAFT" ? "/edit" : ""}` }];
    return [];
  }) };
}
export type GmailSalesLinks = Awaited<ReturnType<typeof getGmailSalesLinksAction>>;

export async function createGmailCustomerAction(id: string, values: CustomerSchemaRequest) {
  const { user } = await requirePermission("master.write");
  if (!hasPermission(user, "sales.read")) return { ok: false as const, message: "You need inbox access to create a customer from email." };
  const message = await ownedNotification(user.id, id);
  const parsed = CustomerSchema.safeParse(values);
  if (!parsed.success) return { ok: false as const, message: "Check the customer details and try again." };

  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}), hashtext(${`gmail-customer:${message.threadId}`}))`;
      const matches = await findGmailCustomers(tx, message);
      if (matches.length > 1) return { ok: false as const, message: "Several customers match this email. Review the matches before creating a customer." };
      const customer = matches[0] ?? await insertCustomer(tx, parsed.data, user.id);
      await tx.gmailNotification.update({ where: { id: message.id, userId: user.id }, data: { customerId: customer.id } });
      return { ok: true as const, message: matches.length ? "Existing customer found." : "Customer created successfully.", data: customer };
    });
    if (result.ok) revalidatePath("/dashboard/customers");
    return result;
  } catch (error) {
    console.error("Gmail customer creation failed", error instanceof Error ? error.name : "Unknown error");
    return { ok: false as const, message: "Could not create the customer. Try again." };
  }
}

export async function searchGmailSalesRecordsAction(kind: RecordType, search: string) {
  await requireAuth();
  recordType.parse(kind);
  const term = z.string().trim().max(150).parse(search);
  const number = /^\d+$/.test(term) ? Number(term) : undefined;
  const numberFilter = number !== undefined && Number.isSafeInteger(number) && number < 2_147_483_647 ? number : undefined;
  if (kind === "QUOTATION") {
    const records = await prisma.quotation.findMany({ where: { deletedAt: null, ...(term ? { OR: [
      { clientName: { contains: term, mode: "insensitive" as const } }, { receivedFromEmail: { contains: term, mode: "insensitive" as const } },
      { receivedFromName: { contains: term, mode: "insensitive" as const } }, ...(numberFilter !== undefined ? [{ quoteNo: numberFilter }] : []),
    ] } : {}) }, select: { id: true, quoteNo: true, quoteFy: true, clientName: true, receivedFromName: true, status: true }, orderBy: { createdAt: "desc" }, take: 15 });
    return records.map(record => ({ id: record.id, title: `Quotation ${record.quoteFy}/${record.quoteNo}`, subtitle: record.clientName || record.receivedFromName || "Unassigned customer", status: record.status as string }));
  }
  const records = await prisma.salesOrder.findMany({ where: { deletedAt: null, ...(term ? { OR: [
    { clientName: { contains: term, mode: "insensitive" as const } }, { receivedFromEmail: { contains: term, mode: "insensitive" as const } },
    { poNumber: { contains: term, mode: "insensitive" as const } }, ...(numberFilter !== undefined ? [{ orderNo: numberFilter }] : []),
  ] } : {}) }, select: { id: true, orderNo: true, orderFy: true, clientName: true, clientNameSnapshot: true, status: true }, orderBy: { createdAt: "desc" }, take: 15 });
  return records.map(record => ({ id: record.id, title: `Order ${record.orderFy}/${record.orderNo}`, subtitle: record.clientName || record.clientNameSnapshot || "Unassigned customer", status: record.status as string }));
}

export async function linkGmailSalesRecordAction(id: string, kind: RecordType, recordId: string) {
  const { user } = await requireAuth();
  const message = await ownedNotification(user.id, id);
  recordType.parse(kind); z.string().uuid().parse(recordId);
  const record = kind === "QUOTATION" ? await prisma.quotation.findFirst({ where: { id: recordId, deletedAt: null }, select: { id: true } }) : await prisma.salesOrder.findFirst({ where: { id: recordId, deletedAt: null }, select: { id: true } });
  if (!record) throw new Error("Sales record not found.");
  await prisma.$transaction((tx) => linkSalesConversation(tx, message, message.threadId, kind, recordId));
}

export async function unlinkGmailSalesRecordAction(linkId: string) {
  const { user } = await requireAuth();
  await prisma.gmailThreadLink.deleteMany({ where: { id: z.string().uuid().parse(linkId), userId: user.id } });
}

export async function createSalesDraftFromGmailAction(id: string, kind: RecordType) {
  const { user } = await requireAuth();
  const message = await ownedNotification(user.id, id);
  recordType.parse(kind);
  if (kind === "ORDER") {
    const quotations = await prisma.gmailThreadLink.findMany({ where: { connectionId: message.connectionId, threadId: message.threadId, quotation: { deletedAt: null, convertedToOrderAt: null, status: { in: ["READY", "SENT", "FOLLOWUP"] } } }, select: { quotationId: true } });
    if (quotations.length === 1 && quotations[0].quotationId) {
      const result = await createDraftSalesOrderAction(quotations[0].quotationId);
      if (!result.ok) throw new Error(result.message);
      const prepared = await readyPreparation(prisma, message.connectionId, message.threadId, kind);
      if (prepared) await setOrderReference(prisma, result.id, prepared, user.id);
      return { id: result.id, href: `/dashboard/sales/orders/${result.id}/edit`, reused: false };
    }
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(async tx => {
        const prepared = await readyPreparation(tx, message.connectionId, message.threadId, kind);
        const buyer = prepared?.buyerName ? await findBuyer(tx, prepared.buyerName) : null;
        const draft = await createGmailSalesDraft(tx, user.id, message, kind, { buyer });
        if (prepared) await fillPreparedDraft(tx, kind, draft.id, prepared, user.id);
        return draft;
      }, { timeout: 20_000 });
    } catch (error) {
      if (attempt < 2 && error && typeof error === "object" && "code" in error && error.code === "P2002") continue;
      throw error;
    }
  }
  throw new Error("Could not create a draft. Try again.");
}
