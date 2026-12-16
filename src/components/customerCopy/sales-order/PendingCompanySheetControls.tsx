"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type PendingClientOption = { key: string; label: string; orders: number; pendingQty: number };

export default function PendingCompanySheetControls({ clients, selectedKey, autoPrint, title, canPrint }: {
  clients: PendingClientOption[];
  selectedKey: string;
  autoPrint: boolean;
  title: string;
  canPrint: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const hasPrinted = React.useRef(false);
  const selected = clients.find((client) => client.key === selectedKey);

  React.useEffect(() => {
    document.title = title;
    if (!autoPrint || hasPrinted.current) return;
    let cancelled = false;
    async function printWhenReady() {
      await document.fonts.ready;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (cancelled || hasPrinted.current) return;
      hasPrinted.current = true;
      window.print();
    }
    void printWhenReady();
    return () => { cancelled = true; };
  }, [autoPrint, title]);

  function selectClient(key: string) {
    setOpen(false);
    router.push(`/sales-orders/pending?client=${encodeURIComponent(key)}`);
  }

  return (
    <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2 p-4 print:hidden">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" role="combobox" aria-expanded={open} aria-label="Select company" className="w-full justify-between sm:w-[360px]">
            <span className="truncate">{selected ? selected.label : "Select company…"}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[360px] p-0" align="start">
          <Command>
            <CommandInput placeholder="Search company…" />
            <CommandList>
              <CommandEmpty>No company with pending orders.</CommandEmpty>
              <CommandGroup>
                {clients.map((client) => (
                  <CommandItem key={client.key} value={`${client.label} ${client.key}`} onSelect={() => selectClient(client.key)}>
                    <Check className={cn("mr-2 h-4 w-4", client.key === selectedKey ? "opacity-100" : "opacity-0")} />
                    <span className="flex-1 truncate">{client.label}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{client.orders} SO · {client.pendingQty} pcs</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      <div className="flex gap-2">
        <Button variant="outline" asChild><a href="/dashboard/sales/pending">Back to Pending Orders</a></Button>
        <Button onClick={() => window.print()} disabled={!canPrint}><Printer className="mr-2 h-4 w-4" />Print / Save PDF</Button>
      </div>
    </div>
  );
}
