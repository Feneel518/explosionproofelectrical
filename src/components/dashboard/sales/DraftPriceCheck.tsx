"use client";

import { useEffect, useMemo, useState } from "react";
import { CircleCheck, Loader2, Send, Trash2, TriangleAlert } from "lucide-react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getDraftVariantAction } from "@/lib/actions/dashboard/gmail/draftActions";
import { getCustomerLastVariantPricesAction, type CustomerLastVariantPriceBySource } from "@/lib/actions/dashboard/sales/quotation/getCustomerLastVariantPricesAction";
import { variantItemFields, type DraftItemRequest } from "@/lib/gmail/draftItemFields";
import { formatCurrencyINR } from "@/lib/helpers/globalHelpers/formatCurrency";
import { missingPrices } from "@/lib/sales/draftPriceCheck";
import type { ProductVariantSearchItem } from "@/lib/types/ProductVariantSeachItem";
import { cn } from "@/lib/utils";
import { CustomerCombobox } from "../global/CustomerCombobox";
import { ProductVariantCombobox } from "../global/ProductVariantCombobox";

type Item = { id: string; title: string; variantId?: string | null; qty: number | string; unit?: string | null; unitPrice: number | string; dispatchedQty?: number; request?: DraftItemRequest };
type LastPrices = Record<string, CustomerLastVariantPriceBySource>;
const searchCatalogue = "search", ownWording = "text";

/** Asks before an item leaves without a price. Shared by both Finalize buttons. */
export function confirmDraftPrices(items: { request?: unknown; unitPrice?: unknown }[] | undefined) {
  const { blank, zero } = missingPrices(items);
  if (blank) { toast.error(`Enter a price for ${blank} ${blank === 1 ? "item" : "items"} before finalizing.`); return false; }
  return !zero || window.confirm(`${zero} ${zero === 1 ? "item has" : "items have"} a price of ₹0. Finalize anyway?`);
}

function latestPrice(row?: CustomerLastVariantPriceBySource) {
  const found = [row?.lastInvoice, row?.lastSalesOrder].filter(price => !!price).sort((a, b) => (b.sourceDate ?? "").localeCompare(a.sourceDate ?? ""));
  return found[0] ?? null;
}

/** One screen to check the items read from an email, enter prices and finalize. */
export function DraftPriceCheck<T extends FieldValues>({ form: typedForm, kind, onRemove, onCustomerChange, onFinalize, finalizing }: {
  form: UseFormReturn<T>; kind: "QUOTATION" | "ORDER"; onRemove: (index: number) => void; onCustomerChange: (customerId: string | null) => void; onFinalize: () => void; finalizing: boolean;
}) {
  // Quotations and orders name these fields the same way.
  const form = typedForm as unknown as UseFormReturn<FieldValues>;
  const items = (form.watch("items") ?? []) as Item[];
  const customerId = form.watch("header.customerId") as string | null | undefined;
  const clientName = form.watch("header.clientName") as string | null | undefined;
  const poNumber = form.watch("header.poNumber") as string | null | undefined;
  const [prices, setPrices] = useState<{ key: string; rows: LastPrices } | null>(null);
  const [searching, setSearching] = useState<Set<string>>(new Set());
  const [changing, setChanging] = useState<string | null>(null);
  const shown = items.some(item => item.request);
  const variantKey = [...new Set(items.flatMap(item => item.variantId ? [item.variantId] : []))].sort().join("|");
  const priceKey = shown && customerId && variantKey ? `${customerId}:${variantKey}` : "";

  useEffect(() => {
    if (!priceKey) return;
    let active = true;
    getCustomerLastVariantPricesAction({ customerId: customerId!, variantIds: variantKey.split("|") }).then(result => {
      if (active) setPrices({ key: priceKey, rows: Object.fromEntries(result.prices.map(row => [row.variantId, row])) });
    }).catch(() => { if (active) setPrices({ key: priceKey, rows: {} }); });
    return () => { active = false; };
  }, [priceKey, customerId, variantKey]);
  const lastPrices = useMemo(() => prices?.key === priceKey ? prices.rows : {}, [prices, priceKey]);
  if (!shown) return null;

  const set = (index: number, values: Record<string, unknown>) => { for (const [name, value] of Object.entries(values)) form.setValue(`items.${index}.${name}`, value, { shouldDirty: true }); };
  const setPrice = (index: number, value: number) => { form.setValue(`items.${index}.unitPrice`, kind === "ORDER" ? value : String(value), { shouldDirty: true, shouldValidate: true }); };
  const stopSearching = (id: string) => setSearching(previous => { const next = new Set(previous); next.delete(id); return next; });
  const applyVariant = (index: number, id: string, variant: ProductVariantSearchItem) => { set(index, variantItemFields(variant)); stopSearching(id); };
  const applyWording = (index: number, item: Item) => {
    const [title, ...rest] = item.request!.text.split("\n");
    const cleared = Object.fromEntries(["sku", "typeNumber", "hardware", "hsnCode", "rating", "terminals", "gasket", "mounting", "cableEntry", "earthing", "cutoutSize", "plateSize", "glass", "wireGuard", "size", "rpm", "kW", "horsePower"].map(name => [name, null]));
    set(index, { ...cleared, productId: null, variantId: null, title: title || "Item", description: rest.join("\n") || null, component: [], showVariantImages: false, showVariantDrawings: false, selectedVariantImageIds: [], selectedVariantDrawingIds: [], variantImagesSnapshot: [], variantDrawingsSnapshot: [] });
    stopSearching(item.id);
  };
  const chooseProduct = async (item: Item, value: string) => {
    const at = () => ((form.getValues("items") ?? []) as Item[]).findIndex(row => row.id === item.id);
    if (value === searchCatalogue) { setSearching(previous => new Set([...previous, item.id])); return; }
    if (value === ownWording) { applyWording(at(), item); return; }
    setChanging(item.id);
    try {
      const variant = await getDraftVariantAction(value);
      const index = at();
      if (!variant) toast.error("This product is no longer active. Choose another one.");
      else if (index >= 0) applyVariant(index, item.id, variant);
    } catch { toast.error("Could not load this product. Please try again."); }
    setChanging(null);
  };

  const last = (item: Item) => item.variantId ? latestPrice(lastPrices[item.variantId]) : null;
  const isBlank = (item: Item) => String(item.unitPrice ?? "").trim() === "" || Number(item.unitPrice) === 0;
  const open = items.filter(isBlank).length;
  const fillable = items.filter(item => isBlank(item) && last(item)).length;
  const total = items.reduce((sum, item) => sum + Number(item.qty || 0) * (Number(item.unitPrice) || 0), 0);
  const fromEmail = items.filter(item => item.request).length;
  const unsure = items.filter(item => item.request && (!item.variantId || item.request.needsReview)).length;

  return <Card className="mb-6">
    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <CardTitle>{kind === "ORDER" ? "Check items and prices" : "Enter prices"}</CardTitle>
        <p className="text-sm text-muted-foreground">{[clientName, kind === "ORDER" && poNumber ? `PO ${poNumber}` : "", `${fromEmail} ${fromEmail === 1 ? "item" : "items"} read from the email`].filter(Boolean).join(" · ")}{unsure > 0 && <span className="text-amber-700 dark:text-amber-400"> · {unsure} to check</span>}</p>
      </div>
      {fillable > 0 && <Button type="button" variant="outline" size="sm" onClick={() => items.forEach((item, index) => { const price = last(item); if (isBlank(item) && price) setPrice(index, price.unitPrice); })}>Use last prices ({fillable})</Button>}
    </CardHeader>
    <CardContent className="space-y-4">
      {!customerId && <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/30 sm:flex-row sm:items-center">
        <p className="flex-1">No saved customer matched this email{clientName ? ` from ${clientName}` : ""}. Choose one to see their last prices and terms.</p>
        <div className="w-full sm:w-72"><CustomerCombobox value={null} onChange={onCustomerChange} /></div>
      </div>}
      <ol className="divide-y border-y">{items.map((item, index) => {
        const price = last(item), current = Number(item.unitPrice) || 0;
        const difference = kind === "ORDER" && price && price.unitPrice > 0 && current > 0 ? Math.round((current - price.unitPrice) / price.unitPrice * 1000) / 10 : 0;
        const options = item.request?.options ?? [];
        const known = !item.variantId || options.some(option => option.variantId === item.variantId);
        const check = item.request?.needsReview ? "Quantity or wording was unclear" : item.request && !item.variantId ? options.length ? "Choose the product" : "Not in the catalogue" : null;
        return <li key={item.id ?? index} className="grid grid-cols-2 gap-3 py-4 md:grid-cols-[minmax(0,1fr)_88px_132px_112px_36px] md:items-start">
          <div className="col-span-2 min-w-0 space-y-2 md:col-span-1">
            {item.request ? <p className="line-clamp-3 whitespace-pre-line break-words text-sm text-muted-foreground" title={item.request.text}><span className="mr-1 font-medium text-foreground">{index + 1}.</span>{item.request.text}</p> : <p className="text-sm"><span className="mr-1 font-medium">{index + 1}.</span>{item.title || "New item"}</p>}
            {item.request && (searching.has(item.id)
              ? <div className="flex gap-2"><div className="min-w-0 flex-1"><ProductVariantCombobox value={item.variantId ?? null} selectedLabel={item.title} onChange={variant => { if (variant) applyVariant(index, item.id, variant); }} /></div><Button type="button" variant="ghost" size="sm" onClick={() => stopSearching(item.id)}>Cancel</Button></div>
              : <Select value={item.variantId ?? ownWording} disabled={changing === item.id} onValueChange={value => void chooseProduct(item, value)}>
                  <SelectTrigger aria-label={`Product for item ${index + 1}`} className={cn("w-full min-w-0 [&>span]:truncate", !item.variantId && options.length > 0 && "border-amber-400")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {!known && <SelectItem value={item.variantId!}>{item.title}</SelectItem>}
                    {options.map(option => <SelectItem key={option.variantId} value={option.variantId}>{option.label}</SelectItem>)}
                    <SelectItem value={ownWording}>{item.variantId ? "Use the customer’s wording" : "No product: customer’s wording"}</SelectItem>
                    <SelectItem value={searchCatalogue}>Search the catalogue…</SelectItem>
                  </SelectContent>
                </Select>)}
            {check && <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400"><TriangleAlert className="size-3.5" aria-hidden="true" />{check}{item.request?.needsReview && <button type="button" className="ml-1 underline" onClick={() => set(index, { request: { ...item.request, needsReview: false } })}>Checked</button>}</p>}
          </div>
          <label className="block space-y-1 text-xs text-muted-foreground">Qty ({item.unit || "Nos"})
            <Input type="number" min={1} step="any" inputMode="decimal" value={item.qty} aria-label={`Quantity for item ${index + 1}`} className="text-right tabular-nums text-foreground"
              onChange={event => { const qty = event.target.value === "" ? "" : Number(event.target.value); set(index, { qty, ...(kind === "ORDER" ? { pendingQty: Math.max(0, Number(qty) - Number(item.dispatchedQty || 0)) } : {}) }); }} />
          </label>
          <div className="space-y-1">
            <label className="block space-y-1 text-xs text-muted-foreground">Unit price (₹)
              <Input inputMode="decimal" type="number" min={0} step="any" value={kind === "ORDER" && Number(item.unitPrice) === 0 ? "" : item.unitPrice} placeholder="Price" aria-label={`Unit price for item ${index + 1}`} className={cn("text-right tabular-nums text-foreground", isBlank(item) && "border-amber-400")}
                onChange={event => { const value = event.target.value; form.setValue(`items.${index}.unitPrice`, kind === "ORDER" ? Number(value) || 0 : value, { shouldDirty: true, shouldValidate: true }); }}
                onKeyDown={event => { if (event.key !== "Enter") return; event.preventDefault(); const fields = [...document.querySelectorAll<HTMLInputElement>("[data-draft-price]")]; fields[fields.indexOf(event.currentTarget) + 1]?.focus(); }} data-draft-price="" />
            </label>
            {price && (current === price.unitPrice ? <p className="flex items-center gap-1 text-xs text-muted-foreground"><CircleCheck className="size-3.5" aria-hidden="true" />Same as last time</p>
              : <button type="button" className="text-left text-xs text-primary underline-offset-2 hover:underline" title={`${price.source === "INVOICE" ? "Invoice" : "Order"} ${price.sourceNo}`} onClick={() => setPrice(index, price.unitPrice)}>Use last {formatCurrencyINR(price.unitPrice)}{price.sourceDate ? ` (${new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric" }).format(new Date(price.sourceDate))})` : ""}</button>)}
            {difference !== 0 && <p className={cn("text-xs", difference < 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>PO is {Math.abs(difference)}% {difference < 0 ? "below" : "above"} last price</p>}
          </div>
          <p className="self-center text-sm font-medium tabular-nums md:self-start md:pt-7 md:text-right"><span className="mr-2 text-xs font-normal text-muted-foreground md:hidden">Total</span>{formatCurrencyINR(Number(item.qty || 0) * current)}</p>
          <Button type="button" variant="ghost" size="icon" className="justify-self-end md:mt-5" aria-label={`Remove item ${index + 1}`} onClick={() => onRemove(index)}><Trash2 /></Button>
        </li>;
      })}</ol>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" role="status">{open ? `${open} ${open === 1 ? "item needs" : "items need"} a price` : "All items have a price"}. You can change anything else in the tabs below.</p>
        <div className="flex items-center gap-4"><p className="text-sm">Total before GST <span className="ml-1 text-lg font-semibold tabular-nums">{formatCurrencyINR(total)}</span></p>
          <Button type="button" disabled={finalizing} onClick={onFinalize}>{finalizing ? <Loader2 className="animate-spin" /> : <Send />}{finalizing ? "Finalizing…" : kind === "ORDER" ? "Finalize order" : "Finalize quotation"}</Button></div>
      </div>
    </CardContent>
  </Card>;
}
