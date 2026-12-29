import type { InvoiceFirm } from "@prisma/client";
import { formatFinancialDocumentNumber } from "@/lib/helpers/globalHelpers/financialYear";

export const INVOICE_FIRMS = ["EXPLOSION_PROOF", "EXPROOF"] as const satisfies readonly InvoiceFirm[];

export const INVOICE_FIRM_LABELS: Record<InvoiceFirm, string> = {
  EXPLOSION_PROOF: "Explosion Proof",
  EXPROOF: "Exproof",
};

export function parseInvoiceFirm(value: unknown): InvoiceFirm {
  return INVOICE_FIRMS.find((firm) => firm === value) ?? "EXPLOSION_PROOF";
}

type InvoiceNumber = { firm: InvoiceFirm; invoiceFy: string; invoiceNo: number };

/** Both firms count from 1 each year, so Exproof numbers always carry a prefix. */
export function formatInvoiceNumber({ firm, invoiceFy, invoiceNo }: InvoiceNumber) {
  return `${firm === "EXPROOF" ? "EXPROOF-" : ""}${formatFinancialDocumentNumber(invoiceFy, invoiceNo)}`;
}

/** The number as printed on customer documents. */
export function formatPrintedInvoiceNumber(invoice: InvoiceNumber) {
  return `${invoice.firm === "EXPROOF" ? "" : "ExIN-"}${formatInvoiceNumber(invoice)}`;
}
