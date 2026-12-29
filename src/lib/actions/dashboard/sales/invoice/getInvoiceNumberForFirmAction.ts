"use server";

import type { InvoiceFirm } from "@prisma/client";
import { requirePermission } from "@/lib/check/permissions";
import { getNextInvoiceNo } from "@/lib/invoices/nextInvoiceNo";
import { prisma } from "@/lib/prisma/db";

/** Number to suggest when a draft is moved to another firm; its own number if it is already saved there. */
export async function getInvoiceNumberForFirmAction(
  invoiceId: string,
  firm: InvoiceFirm,
) {
  await requirePermission("accounts.write");

  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: { firm: true, invoiceFy: true, invoiceNo: true },
  });
  if (!invoice) return { ok: false as const, message: "Invoice not found" };

  return {
    ok: true as const,
    invoiceNo:
      invoice.firm === firm
        ? invoice.invoiceNo
        : await getNextInvoiceNo(prisma, firm, invoice.invoiceFy),
  };
}
