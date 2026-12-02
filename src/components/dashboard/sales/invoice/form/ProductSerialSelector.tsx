"use client";

import * as React from "react";
import { Check, Loader2 } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { getAvailableProductSerialsAction } from "@/lib/actions/dashboard/serial/getAvailableProductSerialsAction";

type Props = {
  productId: string | null | undefined;
  quantity: number;
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
};

export default function ProductSerialSelector({ productId, quantity, value, onChange, disabled }: Props) {
  const [open, setOpen] = React.useState(false);
  const [availability, setAvailability] = React.useState<Awaited<ReturnType<typeof getAvailableProductSerialsAction>>>();
  const [pending, setPending] = React.useState<string[]>(value ?? []);
  const [search, setSearch] = React.useState("");
  const safeQty = Math.max(0, Math.trunc(Number(quantity || 0)));

  React.useEffect(() => {
    if (!open || !productId) return;
    let cancelled = false;
    getAvailableProductSerialsAction(productId).then(
      (result) => { if (!cancelled) setAvailability(result); },
      () => { if (!cancelled) setAvailability({ ok: false, message: "Could not load product serial numbers." }); },
    );
    return () => { cancelled = true; };
  }, [open, productId]);

  function onOpenChange(next: boolean) {
    if (next) {
      setAvailability(undefined);
      setPending(value);
      setSearch("");
    }
    setOpen(next);
  }

  const options = availability?.ok ? availability.serials : [];
  const optionById = new Map(options.map((option) => [option.id, option]));
  const selectedLabels = (value ?? []).map((id) => optionById.get(id)?.serialNumber).filter(Boolean);
  const filtered = options.filter((option) => option.serialNumber.toLowerCase().includes(search.trim().toLowerCase()));

  function toggle(id: string, checked: boolean) {
    setPending((current) => {
      if (!checked) return current.filter((row) => row !== id);
      if (current.includes(id) || current.length >= safeQty) return current;
      return [...current, id];
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-auto min-h-9 w-full justify-start whitespace-normal text-left font-normal" disabled={disabled || !productId || safeQty < 1}>
          {value?.length ? `${value.length} of ${safeQty} serials selected` : "Select pending serials"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Select serial numbers</DialogTitle>
          <DialogDescription>
            {availability?.ok && availability.trackingEnabled
              ? `Select ${safeQty} available serials for ${availability.productName}.`
              : "Check serial tracking for this product."}
          </DialogDescription>
        </DialogHeader>
        {!availability ? (
          <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading available serials...</div>
        ) : !availability.ok ? (
          <div role="alert" className="rounded-md border p-5 text-sm text-muted-foreground">{availability.message}</div>
        ) : !availability.trackingEnabled ? (
          <div className="rounded-md border p-5 text-sm text-muted-foreground">Serial tracking is off for this product. You can finalize the invoice without serial numbers.</div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search serial number" />
              <Button type="button" variant="secondary" onClick={() => setPending(options.slice(0, safeQty).map((row) => row.id))} disabled={options.length < safeQty}>Select first {safeQty}</Button>
            </div>
            <div className="text-sm text-muted-foreground">{pending.length} selected · {options.length} available</div>
            <ScrollArea className="h-80 rounded-md border">
              <div className="grid gap-1 p-2 sm:grid-cols-2">
                {filtered.map((option) => {
                  const checked = pending.includes(option.id);
                  return (
                    <label key={option.id} className="flex cursor-pointer items-center gap-3 rounded p-2 hover:bg-muted">
                      <Checkbox checked={checked} onCheckedChange={(next) => toggle(option.id, next === true)} disabled={!checked && pending.length >= safeQty} />
                      <span className="font-mono text-sm">{option.serialNumber}</span>
                      {checked ? <Check className="ml-auto size-4 text-green-600" /> : null}
                    </label>
                  );
                })}
                {!filtered.length ? <div className="col-span-2 py-8 text-center text-sm text-muted-foreground">No available serial numbers found.</div> : null}
              </div>
            </ScrollArea>
          </div>
        )}
        <DialogFooter>
          <Button asChild variant="link">
            <Link href="/dashboard/serial" target="_blank" rel="noopener noreferrer">Manage serial tracking</Link>
          </Button>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>Close</Button>
          {availability?.ok && availability.trackingEnabled && (
            <Button type="button" onClick={() => { onChange(pending); setOpen(false); }} disabled={pending.length !== safeQty}>Use selected serials</Button>
          )}
        </DialogFooter>
      </DialogContent>
      {selectedLabels.length ? <div className="mt-1 text-xs text-muted-foreground">{selectedLabels.join(", ")}</div> : null}
    </Dialog>
  );
}
