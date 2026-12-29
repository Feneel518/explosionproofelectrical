import type { InvoiceFirm, Prisma } from "@prisma/client";

export async function getNextInvoiceNo(
  db: Pick<Prisma.TransactionClient, "invoice">,
  firm: InvoiceFirm,
  invoiceFy: string,
) {
  const latest = await db.invoice.findFirst({
    where: { firm, invoiceFy },
    orderBy: { invoiceNo: "desc" },
    select: { invoiceNo: true },
  });
  return (latest?.invoiceNo ?? 0) + 1;
}
