import type { Prisma } from "@prisma/client";
import { lockStockEntity } from "./lockStockEntity";
import { postStockMovement } from "./postStockMovement";

/**
 * Takes invoiced pieces out of finished stock. Pieces already sent on a delivery challan for
 * the same order left stock then, and are not taken twice. Returns how many pieces of each
 * product were already made; the parts for the rest are deducted by the invoice.
 */
export async function postInvoiceFinishedGoods(tx: Prisma.TransactionClient, input: {
  invoiceId: string;
  referenceNo: string;
  salesOrderId: string | null;
  items: { variantId: string | null; qty: number }[];
  movementDate: Date;
  actorName: string | null;
  createdById: string;
}) {
  const made = new Map<string, number>();
  const wanted = new Map<string, number>();
  for (const item of input.items) {
    if (item.variantId) wanted.set(item.variantId, (wanted.get(item.variantId) ?? 0) + Math.max(0, Math.trunc(item.qty)));
  }

  for (const [productVariantId, qty] of [...wanted].sort(([a], [b]) => a.localeCompare(b))) {
    await lockStockEntity(tx, { productVariantId });
    const balance = await tx.stockBalance.findUnique({ where: { productVariantId }, select: { qtyOnHand: true } });
    const onHand = Math.floor(Number(balance?.qtyOnHand ?? 0));

    let sentOnChallan = 0;
    if (input.salesOrderId) {
      const [sent, invoiced] = await Promise.all([
        tx.deliveryChallanItem.aggregate({
          where: { productVariantId, deliveryChallan: { salesOrderId: input.salesOrderId, deletedAt: null, type: "TO_BE_BILLED", status: { in: ["ISSUED", "PARTIALLY_CLOSED", "CLOSED"] } } },
          _sum: { qty: true },
        }),
        tx.invoiceItem.aggregate({
          where: { variantId: productVariantId, invoiceId: { not: input.invoiceId }, invoice: { salesOrderId: input.salesOrderId, status: "FINALIZED" } },
          _sum: { qty: true },
        }),
      ]);
      sentOnChallan = Math.max(0, Number(sent._sum.qty ?? 0) - Number(invoiced._sum.qty ?? 0));
    }

    const sent = Math.min(qty, sentOnChallan);
    const take = Math.max(0, Math.min(onHand, qty - sent));
    made.set(productVariantId, sent + take);
    if (take <= 0) continue;
    await postStockMovement(tx, {
      productVariantId, movementType: "OUT", referenceType: "INVOICE", referenceId: input.invoiceId, referenceNo: input.referenceNo,
      qty: take, movementDate: input.movementDate, actorName: input.actorName, createdById: input.createdById,
      remarks: `Finished goods sold on invoice ${input.referenceNo}`,
    });
  }
  return made;
}
