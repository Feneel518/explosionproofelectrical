import type { Prisma } from "@prisma/client";
import { parseOrderDiscount } from "@/lib/helpers/globalHelpers/orderDiscount";
import { calculateInvoiceAmounts, type InvoiceDiscount } from "./amounts";

/**
 * Starting discount for an invoice raised against a sales order.
 * A percentage applies to every invoice. A rupee amount belongs to the whole order,
 * so only what earlier finalized invoices have not already given is carried over.
 * Orders whose saved total has no discount were agreed at full price and carry none.
 */
export async function getOrderInvoiceDiscount(
  tx: Prisma.TransactionClient,
  order: { id: string; discount: string | null; discountTotal: unknown },
  items: { qty: number; unitPrice: number }[],
) {
  const { subtotal } = calculateInvoiceAmounts(items);
  const orderDiscountTotal = Number(order.discountTotal ?? 0);
  let discount: InvoiceDiscount = { type: "AMOUNT", value: 0 };

  if (orderDiscountTotal > 0) {
    const parsed = parseOrderDiscount(order.discount);
    if (parsed?.type === "PERCENTAGE") {
      discount = parsed;
    } else {
      const given = await tx.invoice.aggregate({
        where: { salesOrderId: order.id, status: "FINALIZED" },
        _sum: { discountTotal: true },
      });
      const left = orderDiscountTotal - Number(given._sum.discountTotal ?? 0);
      discount.value = Math.round(Math.min(subtotal, Math.max(0, left)) * 100) / 100;
    }
  }

  const { discountTotal, taxableTotal } = calculateInvoiceAmounts(items, undefined, discount);
  return { discountType: discount.type, discountValue: discount.value, discountTotal, taxableTotal };
}
