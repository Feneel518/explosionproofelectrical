export type OrderDiscount = { type: "PERCENTAGE" | "AMOUNT"; value: number };

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Reads the free-text discount shared by quotations and sales orders.
 * "5%" is a percentage and "₹50" / "Rs. 50" / "50/-" is an amount. A bare number
 * up to 100 is a percentage (quotations print it with "%"); above 100 it is rupees.
 * Returns null when the text is not a usable discount.
 */
export function parseOrderDiscount(input?: string | null): OrderDiscount | null {
  const text = (input ?? "").trim().toLowerCase().replace(/,/g, "");
  if (!text || /^(-+|nil|none|no|na|n\/a)$/.test(text)) return { type: "AMOUNT", value: 0 };

  const match = text.match(/^(₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?|\.\d+)\s*(%|percent|\/-)?$/);
  if (!match) return null;

  const [, currency, digits, suffix] = match;
  const value = Number(digits);
  const percent = suffix === "%" || suffix === "percent";
  if (!Number.isFinite(value) || (percent && (currency || value > 100))) return null;

  const rupees = Boolean(currency) || suffix === "/-" || (!percent && value > 100);
  return { type: rupees ? "AMOUNT" : "PERCENTAGE", value: round2(value) };
}

export function calculateOrderTotals(rawSubtotal: number, input?: string | null) {
  const subtotal = round2(rawSubtotal);
  const discount = parseOrderDiscount(input);
  const deduction = !discount
    ? 0
    : round2(discount.type === "PERCENTAGE" ? (subtotal * discount.value) / 100 : discount.value);
  const error = !discount
    ? "Enter a percentage such as 5% (up to 100%) or an amount such as ₹1000"
    : deduction > subtotal
      ? "Discount cannot exceed the subtotal"
      : null;
  const discountTotal = error ? 0 : deduction;
  return { subtotal, discountTotal, total: round2(subtotal - discountTotal), error };
}
