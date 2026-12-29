import type { Prisma } from "@prisma/client";

const toThousandths = (value: unknown) => Math.round(Number(value) * 1000);

export async function getFinalizedReceiptQuantities(
  db: Pick<Prisma.TransactionClient, "goodsReceiptNoteItem">,
  purchaseOrderId: string,
) {
  const receipts = await db.goodsReceiptNoteItem.groupBy({
    by: ["rawMaterialId"],
    where: { rawMaterialId: { not: null }, grn: { purchaseOrderId, status: "FINALIZED" } },
    _sum: { qty: true },
  });

  return new Map(receipts.flatMap(({ rawMaterialId, _sum }) =>
    rawMaterialId ? [[rawMaterialId, toThousandths(_sum.qty)] as const] : [],
  ));
}

// Linked GRNs identify the material, so apply prior receipts across repeated PO lines in order.
export function getOutstandingPurchaseLines<T extends { rawMaterialId: string; qty: unknown }>(
  items: T[],
  finalized: ReadonlyMap<string, number>,
) {
  const unallocated = new Map(finalized);
  return items.flatMap((item) => {
    const ordered = toThousandths(item.qty);
    const received = unallocated.get(item.rawMaterialId) ?? 0;
    const remaining = Math.max(0, ordered - received);
    unallocated.set(item.rawMaterialId, Math.max(0, received - ordered));
    return remaining > 0 ? [{ item, qty: remaining / 1000 }] : [];
  });
}

export function getPurchaseReceiptProgress<T extends { rawMaterialId: string; title: string; unit: string; qty: unknown }>(
  items: T[],
  finalized: ReadonlyMap<string, number>,
) {
  const ordered = new Map<string, { item: T; quantity: number }>();
  for (const item of items) {
    const previous = ordered.get(item.rawMaterialId);
    ordered.set(item.rawMaterialId, {
      item: previous?.item ?? item,
      quantity: (previous?.quantity ?? 0) + toThousandths(item.qty),
    });
  }

  return Array.from(ordered, ([materialId, { item, quantity }]) => {
    const received = finalized.get(materialId) ?? 0;
    return {
      materialId,
      title: item.title,
      unit: item.unit,
      ordered: quantity / 1000,
      received: received / 1000,
      difference: (quantity - received) / 1000,
    };
  });
}
