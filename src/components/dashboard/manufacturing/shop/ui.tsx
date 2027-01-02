"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Ellipsis, Minus, Plus, Search, Undo2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ItemImage } from "@/components/work/ItemImage";
import { undoEntryAction, type ShopResult } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import { cn } from "@/lib/utils";

export function useShopAction() {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  /** `before` shows the expected result at once; React drops it if the save fails. */
  const run = (work: () => Promise<ShopResult>, done?: () => void, before?: () => void) => start(async () => {
    before?.();
    try {
      const result = await work();
      // Often someone else moved it first, so show how things are now.
      if (!result.ok) { toast.error(result.message, { duration: 8000 }); router.refresh(); return; }
      const { entryId } = result;
      toast.success(result.message, entryId ? {
        duration: 10000,
        action: { label: "Undo", onClick: () => run(() => undoEntryAction(entryId)) },
      } : undefined);
      done?.();
      router.refresh();
    } catch {
      toast.error("Not saved. Check the internet and try again.");
    }
  });
  return { pending, run };
}

/** The photo, or the first letters until one is uploaded. */
export function ItemPicture({ name, photoUrl, className }: { name: string; photoUrl?: string | null; className?: string }) {
  if (photoUrl) return <ItemImage src={photoUrl} width={96} className={cn("size-11 shrink-0 rounded-lg bg-white object-contain", className)} />;
  return (
    <span aria-hidden="true" className={cn("grid size-11 shrink-0 place-items-center rounded-lg bg-muted text-xs font-medium text-muted-foreground uppercase", className)}>
      {name.split(/\s+/).slice(0, 2).map((word) => word[0]).join("")}
    </span>
  );
}

const numberOnly = (value: string, decimals: boolean) => value.replace(decimals ? /[^\d.]/g : /\D/g, "").replace(/(\..*)\./g, "$1");

/** Large number box with plus and minus, for thumbs and quick entry. */
export function BigNumber({ label, value, onChange, max, unit, decimals = false, hint, autoFocus }: {
  label: string; value: string; onChange: (value: string) => void; max?: number; unit?: string; decimals?: boolean; hint?: React.ReactNode; autoFocus?: boolean;
}) {
  const id = React.useId();
  const now = Number(value || 0);
  const over = max != null && now > max;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-stretch gap-2">
        {!decimals && <Button type="button" variant="outline" className="size-12 shrink-0" aria-label={`One less, ${label}`} disabled={now <= 0} onClick={() => onChange(String(Math.max(0, now - 1)))}><Minus className="size-5" /></Button>}
        <div className="relative min-w-0 flex-1">
          <Input id={id} autoFocus={autoFocus} inputMode={decimals ? "decimal" : "numeric"} autoComplete="off" placeholder="0" value={value} aria-invalid={over}
            onChange={(event) => onChange(numberOnly(event.target.value, decimals).slice(0, 10))}
            className={cn("h-12 text-center text-lg font-semibold tabular-nums md:text-lg", unit && "pr-10")} />
          {unit && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">{unit}</span>}
        </div>
        {!decimals && <Button type="button" variant="outline" className="size-12 shrink-0" aria-label={`One more, ${label}`} disabled={max != null && now >= max} onClick={() => onChange(String(now + 1))}><Plus className="size-5" /></Button>}
        {max != null && max > 0 && <Button type="button" variant="outline" className="h-12 shrink-0 px-4" onClick={() => onChange(String(max))}>All {max}</Button>}
      </div>
      {over ? <p role="alert" className="text-sm text-[#ffa6ad]">Only {max} here.</p> : hint && <div className="text-sm text-muted-foreground">{hint}</div>}
    </div>
  );
}

/** Tap to choose. Shows a tick, so colour is not the only sign. */
export function Choice<T extends string>({ label, value, onChange, options, columns }: { label: string; value: T | null; onChange: (value: T) => void; options: { value: T; label: string; sub?: string; picture?: React.ReactNode }[]; columns?: string }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className={cn("grid gap-2", columns ?? "grid-cols-2")}>
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}
            className={cn("relative flex min-h-12 items-center gap-3 rounded-lg border px-3 py-2 pr-8 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", option.value === value ? "border-primary bg-primary/10" : "hover:bg-white/5")}>
            {option.picture}
            <span className="min-w-0"><span className="block text-sm leading-tight font-medium break-words">{option.label}</span>{option.sub && <span className="block text-xs text-muted-foreground">{option.sub}</span>}</span>
            {option.value === value && <Check className="absolute top-2 right-2 size-4 text-primary" />}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function useSearch<T>(items: T[], text: (item: T) => string) {
  const [query, setQuery] = React.useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? items.filter((item) => words.every((word) => text(item).toLowerCase().includes(word))) : items;
  return { query, setQuery, found };
}
export function SearchBox({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div className="relative">
      <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input aria-label={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)} className="pl-9" />
    </div>
  );
}

/** A list made on the server, with a search box over it. */
export function SearchList({ label, items }: { label: string; items: { id: string; search: string; row: React.ReactNode }[] }) {
  const { query, setQuery, found } = useSearch(items, (item) => item.search);
  return (
    <>
      <div className="border-b p-3"><SearchBox label={label} value={query} onChange={setQuery} /></div>
      {found.length ? <ul className="divide-y">{found.map((item) => <React.Fragment key={item.id}>{item.row}</React.Fragment>)}</ul> : <p className="px-5 py-12 text-center text-sm text-muted-foreground">Nothing found for “{query}”.</p>}
    </>
  );
}

/** Date and note stay folded away because today is nearly always right. */
export type Extra = { date: string; workerName: string; notes: string; billNo: string };
export const emptyExtra = (today: string): Extra => ({ date: today, workerName: "", notes: "", billNo: "" });
export function MoreDetails({ value, onChange, today, workers, billNo }: { value: Extra; onChange: (value: Extra) => void; today: string; workers?: string[]; billNo?: boolean }) {
  const id = React.useId();
  const set = (key: keyof Extra) => (event: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [key]: event.target.value });
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">More: date{workers ? ", worker" : ""}{billNo ? ", bill no." : ""}, note{value.date !== today && <strong> · {value.date}</strong>}</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor={`${id}d`}>Date</Label><Input id={`${id}d`} type="date" required max={today} value={value.date} onChange={set("date")} /></div>
        {workers && <div className="space-y-1"><Label htmlFor={`${id}w`}>Worker</Label><Input id={`${id}w`} list={`${id}l`} maxLength={120} value={value.workerName} onChange={set("workerName")} /><datalist id={`${id}l`}>{workers.map((name) => <option key={name} value={name} />)}</datalist></div>}
        {billNo && <div className="space-y-1"><Label htmlFor={`${id}b`}>Bill or challan no.</Label><Input id={`${id}b`} maxLength={80} value={value.billNo} onChange={set("billNo")} /></div>}
        <div className="space-y-1"><Label htmlFor={`${id}n`}>Note</Label><Input id={`${id}n`} maxLength={500} value={value.notes} onChange={set("notes")} /></div>
      </div>
    </details>
  );
}

/** A dialog opens from its own button, or from a "more" menu that controls it. */
export type Opener = { trigger?: React.ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void };

export function ActionDialog({ trigger, title, description, children, wide, ...control }: Opener & { title: string; description?: string; children: (close: () => void) => React.ReactNode; wide?: boolean }) {
  const [own, setOwn] = React.useState(false);
  const open = control.open ?? own;
  const setOpen = control.onOpenChange ?? setOwn;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className={wide ? "sm:max-w-2xl" : undefined}>
        <DialogHeader><DialogTitle className="pr-6">{title}</DialogTitle><DialogDescription className={description ? undefined : "sr-only"}>{description ?? title}</DialogDescription></DialogHeader>
        {children(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  );
}

/** Less used actions, behind the same "..." button as the other tables. */
export function MoreMenu({ label, items }: { label: string; items: { label: string; icon: LucideIcon; dialog: (opener: Opener) => React.ReactNode }[] }) {
  const [open, setOpen] = React.useState<string | null>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label={`More for ${label}`}><Ellipsis /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">{items.map((item) => <DropdownMenuItem key={item.label} className="min-h-10" onSelect={() => setOpen(item.label)}><item.icon />{item.label}</DropdownMenuItem>)}</DropdownMenuContent>
      </DropdownMenu>
      {items.map((item) => <React.Fragment key={item.label}>{item.dialog({ open: open === item.label, onOpenChange: (next) => setOpen(next ? item.label : null) })}</React.Fragment>)}
    </>
  );
}

export function SaveButton({ pending, disabled, children }: { pending: boolean; disabled?: boolean; children: React.ReactNode }) {
  return <Button type="submit" className="h-11 w-full text-base" disabled={pending || disabled}>{pending ? "Saving…" : children}</Button>;
}

export function UndoButton({ entryId, label }: { entryId: string; label: string }) {
  const { pending, run } = useShopAction();
  return (
    <ActionDialog title="Undo this entry?" description={`${label}. Stock and balances go back to how they were.`} trigger={<Button size="sm" variant="ghost" className="text-muted-foreground" aria-label={`Undo ${label}`}><Undo2 className="size-4" />Undo</Button>}>
      {(close) => <Button variant="destructive" className="h-11" disabled={pending} onClick={() => run(() => undoEntryAction(entryId), close)}>{pending ? "Undoing…" : "Yes, undo it"}</Button>}
    </ActionDialog>
  );
}

export function PrintButton({ label = "Print bill" }: { label?: string }) {
  return <Button variant="outline" onClick={() => window.print()}>{label}</Button>;
}
