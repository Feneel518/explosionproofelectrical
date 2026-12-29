"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { FilePlus2, Link2, LoaderCircle, ShoppingCart, Sparkles, TriangleAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { dismissGmailDraftAction, type GmailDraftSuggestion as Suggestion } from "@/lib/actions/dashboard/gmail/draftActions";
import { createSalesDraftFromGmailAction } from "@/lib/actions/dashboard/gmail/salesLinksActions";
import { linkGmailSalesSuggestionAction } from "@/lib/actions/dashboard/gmail/suggestionActions";
import { cn } from "@/lib/utils";
import { mailRequest } from "./mailClient";
import { gmailIconButton, gmailPillButton } from "./gmailUi";

const primary = "inline-flex h-9 items-center gap-2 rounded-full bg-(--gm-primary) px-4 text-sm font-medium text-(--gm-on-primary) hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary) focus-visible:ring-offset-2 disabled:opacity-60 [&_svg]:size-[18px]";
const money = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);

/** Offers the quotation or order this email asks for, with the items already read when they are ready. */
export function GmailDraftSuggestion({ id, onChanged }: { id: string; onChanged: () => void }) {
  const router = useRouter();
  const [data, setData] = useState<Suggestion | null>(null);
  const [failed, setFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [pending, startTransition] = useTransition();
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  const load = useCallback(async () => {
    try { const result = await mailRequest({ op: "suggestion", id }); if (active.current) { setData(result); setFailed(false); } }
    catch { if (active.current) setFailed(true); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  // Reading continues on the server, also when it was started elsewhere.
  const waiting = data?.state === "PROCESSING" && !reading;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 5000);
    return () => window.clearInterval(timer);
  }, [waiting, load]);

  if (failed && !data) return <Card><p role="alert" className="text-sm text-(--gm-text)">Could not check whether this email needs a quotation or an order. <button type="button" className="font-medium text-(--gm-primary) hover:underline" onClick={() => void load()}>Try again</button></p></Card>;
  const kind = data?.kind;
  if (!data || !kind || data.state === "DISMISSED") return null;
  const quotation = kind === "QUOTATION";
  const name = quotation ? "quotation" : "sales order";
  const Icon = quotation ? FilePlus2 : ShoppingCart;
  const { draft, existingOrder, fromQuotation } = data;
  const busy = reading || data.state === "PROCESSING";

  const prepare = async () => {
    setReading(true);
    try {
      const result = await mailRequest({ op: "prepare", id, kind });
      if (active.current) setData(result);
      onChanged();
    } catch { toast.error("The items could not be read. Please try again."); if (active.current) void load(); }
    if (active.current) setReading(false);
  };
  const create = () => startTransition(async () => {
    try { const record = await createSalesDraftFromGmailAction(id, kind); router.push(record.href); onChanged(); }
    catch { toast.error(`Could not create the ${name}. Please try again.`); }
  });
  const link = () => startTransition(async () => {
    try { await linkGmailSalesSuggestionAction(id, "ORDER", existingOrder!.id); toast.success(`Mail linked to ${existingOrder!.label}.`); onChanged(); await load(); }
    catch { toast.error("Could not link this email. Please try again."); }
  });
  const dismiss = () => startTransition(async () => {
    try { await dismissGmailDraftAction(id, kind); setData(previous => previous ? { ...previous, state: "DISMISSED" } : previous); onChanged(); }
    catch { toast.error("Could not hide this suggestion. Please try again."); }
  });

  const readButton = <button type="button" className={fromQuotation || existingOrder ? gmailPillButton : primary} disabled={pending} onClick={() => void prepare()}><Sparkles />{data.state === "NONE" || data.state === "PENDING" ? fromQuotation ? "Read PO number and date" : "Read items for me" : "Read again"}</button>;
  const items = draft ? showAll ? draft.items : draft.items.slice(0, 4) : [];
  const unmatched = draft?.items.filter(item => !item.product).length ?? 0;

  return <Card>
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-(--gm-primary)" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-medium text-(--gm-text)">
          {existingOrder ? `${existingOrder.label} already has PO ${existingOrder.poNumber}` : draft && !fromQuotation ? `Draft ${name} ready · ${draft.items.length} ${draft.items.length === 1 ? "item" : "items"}` : quotation ? "This looks like an enquiry" : "This looks like a purchase order"}
        </h3>
        <p className="mt-0.5 text-sm leading-6 text-(--gm-muted)">
          {existingOrder ? `Entered for ${existingOrder.customer}. Link this email to it instead of entering the order twice.`
            : busy ? "Reading the items and matching them to your products. This can take a minute; you can keep working."
            : fromQuotation ? `Items and prices come from ${fromQuotation}, which is linked to this email.${draft?.poNumber ? ` PO ${draft.poNumber} will be filled in.` : ""}`
            : draft ? [draft.source === "Email" ? "Read from the email text" : `Read from ${draft.source}`, draft.poNumber && `PO ${draft.poNumber}`, draft.buyerName].filter(Boolean).join(" · ")
            : data.state === "NO_ITEMS" ? data.error || "No product items were found in this email or its PDFs."
            : data.state === "FAILED" ? data.error || "The items could not be read."
            : `Items can be read from the email and its PDFs by the AI reader, so the draft ${name} opens filled in.`}
        </p>
      </div>
      <button type="button" className={cn(gmailIconButton, "-mr-2 -mt-1 size-8 [&_svg]:size-4")} disabled={pending || busy} aria-label="Hide this suggestion" title={`No ${name} needed`} onClick={dismiss}><X /></button>
    </div>
    {draft && !existingOrder && !fromQuotation && !busy && <div className="sm:pl-8">
      <ul className="mt-2 divide-y divide-(--gm-border) border-y border-(--gm-border)">{items.map((item, index) => <li key={index} className="flex items-start gap-3 py-2 text-sm">
        <span className="min-w-0 flex-1"><span className="line-clamp-2 break-words text-(--gm-text)">{item.product || item.text}</span>{item.product ? <span className="line-clamp-1 text-xs text-(--gm-muted)">Customer wrote: {item.text}</span>
          : <span className="text-xs text-[#8a4b00] dark:text-[#fdd663]">{item.choices ? `${item.choices} possible ${item.choices === 1 ? "product" : "products"}, choose in the draft` : "Not in the catalogue, keeps the customer’s wording"}</span>}</span>
        <span className="shrink-0 text-right tabular-nums text-(--gm-text)">{item.quantity === null ? "Qty?" : item.quantity.toLocaleString("en-IN")} {item.unit || "Nos"}{item.unitPrice !== null && <span className="block text-xs text-(--gm-muted)">@ {draft.currency && draft.currency !== "INR" ? draft.currency : "₹"} {money(item.unitPrice)}</span>}</span>
      </li>)}</ul>
      {draft.items.length > 4 && <button type="button" className="mt-2 text-sm font-medium text-(--gm-primary) hover:underline" onClick={() => setShowAll(value => !value)}>{showAll ? "Show fewer" : `Show all ${draft.items.length} items`}</button>}
      {(unmatched > 0 || draft.warnings.length > 0) && <p className="mt-2 flex gap-2 text-xs leading-5 text-(--gm-muted)"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /><span>{[unmatched ? `${unmatched} of ${draft.items.length} items need a product chosen.` : "", ...draft.warnings].filter(Boolean).join(" ")}</span></p>}
    </div>}
    <div className="mt-3 flex flex-wrap items-center gap-2 sm:pl-8">
      {busy ? <span role="status" className="inline-flex h-9 items-center gap-2 text-sm text-(--gm-muted)"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Reading items…</span>
        : existingOrder ? <><button type="button" className={primary} disabled={pending} onClick={link}><Link2 />Link to {existingOrder.label}</button><button type="button" className={gmailPillButton} disabled={pending} onClick={create}>Create another order</button></>
        : fromQuotation ? <><button type="button" className={primary} disabled={pending} onClick={create}><Icon />Create order from quotation</button>{!draft && readButton}</>
        : draft ? <button type="button" className={primary} disabled={pending} onClick={create}><Icon />{pending ? "Opening…" : quotation ? "Enter prices" : "Check prices"}</button>
        : <>{readButton}<button type="button" className={gmailPillButton} disabled={pending} onClick={create}>Start an empty {name}</button></>}
    </div>
  </Card>;
}

function Card({ children }: { children: React.ReactNode }) {
  return <section aria-label="Suggested next step" className="mx-4 mb-4 rounded-2xl bg-(--gm-app) px-4 py-3 sm:ml-[72px] sm:mr-6">{children}</section>;
}
