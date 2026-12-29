type PricedItem = { request?: unknown; unitPrice?: unknown };

/** Items read from an email start without a price, so finalizing must not pass over them. */
export function missingPrices(items: PricedItem[] | undefined) {
  if (!items?.some(item => item.request)) return { blank: 0, zero: 0 };
  const isBlank = (item: PricedItem) => String(item.unitPrice ?? "").trim() === "" || !Number.isFinite(Number(item.unitPrice));
  return { blank: items.filter(isBlank).length, zero: items.filter(item => !isBlank(item) && Number(item.unitPrice) === 0).length };
}
