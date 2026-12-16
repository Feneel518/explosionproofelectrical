"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "nextjs-toploader/app";
import { toast } from "sonner";
import { AlertTriangle, Boxes, Layers, PlayCircle, RotateCcw, Search, StopCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  clearAllStockAction,
  setInventoryTrackingModeAction,
  startStockTrackingAction,
  stopStockTrackingAction,
} from "@/lib/actions/superadmin/inventoryTrackingActions";
import { CLEAR_STOCK_CONFIRMATION } from "@/lib/helpers/inventory/stockTracking";

export type TrackingMaterialRow = {
  id: string;
  name: string;
  code: string | null;
  unit: string;
  tracked: boolean;
  trackingStartedAt: string | null;
  qtyOnHand: number;
  bomUses: number;
};

type Kind = "RAW" | "CASTING";

function dateLabel(value: string | null) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(value));
}

function qty(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

export default function InventoryTrackingPanel({ mode, stockResetAt, nonZeroBalances, activeBoms, rawMaterials, castings }: {
  mode: "ALL" | "SELECTED";
  stockResetAt: string | null;
  nonZeroBalances: number;
  activeBoms: number;
  rawMaterials: TrackingMaterialRow[];
  castings: TrackingMaterialRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [kind, setKind] = useState<Kind>("RAW");
  const [search, setSearch] = useState("");
  const [trackedOnly, setTrackedOnly] = useState(false);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [confirmText, setConfirmText] = useState("");

  const rows = kind === "RAW" ? rawMaterials : castings;
  const trackedCount = rawMaterials.filter((row) => row.tracked).length + castings.filter((row) => row.tracked).length;
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter((row) =>
      (!trackedOnly || row.tracked) &&
      (!needle || [row.name, row.code ?? ""].some((value) => value.toLowerCase().includes(needle))));
  }, [rows, search, trackedOnly]);

  function run(action: () => Promise<{ ok: boolean; message: string }>, after?: () => void) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        toast.success(result.message);
        after?.();
        router.refresh();
      } else {
        toast.error(result.message);
      }
    });
  }

  function start(row: TrackingMaterialRow) {
    const raw = counts[row.id] ?? "";
    const countedQty = raw.trim() === "" ? 0 : Number(raw);
    if (!Number.isFinite(countedQty) || countedQty < 0) {
      toast.error("Enter the physical count (0 or more).");
      return;
    }
    run(() => startStockTrackingAction({ kind, id: row.id, countedQty }), () => setCounts((prev) => ({ ...prev, [row.id]: "" })));
  }

  return (
    <section id="inventory-tracking" aria-label="Inventory tracking" className="mt-12 scroll-mt-8 border-t border-white/10 pt-10">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-sm bg-orange-500 text-[#07111f] shadow-[6px_6px_0_#26374d]">
            <Boxes className="size-6" />
          </span>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[.3em] text-orange-400">Owner control / inventory</p>
            <h2 className="font-serif text-3xl font-semibold tracking-tight">Inventory tracking</h2>
            <p className="mt-1 text-sm text-slate-400">Choose which materials move stock. GRNs, sales (via BOM), issues and casting jobs only touch tracked materials.</p>
          </div>
        </div>

        <section className="mb-8 grid gap-px overflow-hidden rounded-sm border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Mode", mode === "SELECTED" ? "Limited" : "All"],
            ["Tracked materials", String(trackedCount)],
            ["Products with BOM", String(activeBoms)],
            ["Non-zero balances", String(nonZeroBalances)],
          ].map(([label, value]) => (
            <div key={label} className="bg-[#0c1929] p-5">
              <div className="text-xs uppercase tracking-[.14em] text-slate-400">{label}</div>
              <div className="mt-3 font-mono text-3xl font-semibold">{value}</div>
            </div>
          ))}
        </section>

        <div className="mb-8 grid gap-6 lg:grid-cols-2">
          <section className="rounded-sm border border-white/10 bg-[#0c1929] p-6">
            <p className="font-mono text-[10px] uppercase tracking-[.25em] text-orange-400">Tracking mode</p>
            <h2 className="mt-1 font-serif text-2xl">What moves stock?</h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {([
                ["SELECTED", "Selected materials only", "Only materials you start below are counted. Everything else is recorded on documents without touching stock."],
                ["ALL", "All materials", "Every raw material and casting moves stock (switch once you're comfortable with the flow)."],
              ] as const).map(([value, title, text]) => (
                <button
                  key={value}
                  type="button"
                  disabled={pending || mode === value}
                  onClick={() => {
                    if (value === "ALL" && !window.confirm("Track ALL materials? Materials you have not counted will start from their current (likely zero) balance.")) return;
                    run(() => setInventoryTrackingModeAction(value));
                  }}
                  className={`rounded-sm border p-4 text-left transition ${mode === value ? "border-orange-400 bg-orange-500/10" : "border-white/10 hover:border-white/30"} disabled:cursor-default`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{title}</span>
                    {mode === value ? <span className="rounded-sm bg-orange-500 px-2 py-0.5 font-mono text-[10px] text-white">ACTIVE</span> : null}
                  </div>
                  <p className="mt-2 text-xs text-slate-400">{text}</p>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-sm border border-rose-400/30 bg-rose-500/5 p-6">
            <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[.25em] text-rose-300"><AlertTriangle className="size-3.5" /> Reset</p>
            <h2 className="mt-1 font-serif text-2xl">Clear all stock</h2>
            <p className="mt-2 text-sm text-slate-400">
              Sets every stock balance to 0, un-tracks every material and turns on limited tracking. GRNs, invoices and the movement history stay as they are — a STOCK-RESET entry is added to the ledger for each item.
            </p>
            <p className="mt-2 text-xs text-slate-500">Last reset: {dateLabel(stockResetAt)}</p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Input
                value={confirmText}
                onChange={(event) => setConfirmText(event.target.value)}
                placeholder={`Type ${CLEAR_STOCK_CONFIRMATION}`}
                aria-label="Type confirmation to clear stock"
                className="border-white/15 bg-[#07111f] text-slate-100"
              />
              <Button
                variant="destructive"
                disabled={pending || confirmText.trim().toUpperCase() !== CLEAR_STOCK_CONFIRMATION}
                onClick={() => run(() => clearAllStockAction(confirmText), () => setConfirmText(""))}>
                <RotateCcw className="mr-2 size-4" /> Clear stock
              </Button>
            </div>
          </section>
        </div>

        <section className="rounded-sm border border-white/10 bg-[#0c1929] p-6">
          <div className="mb-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[.25em] text-orange-400">Materials</p>
              <h2 className="mt-1 font-serif text-2xl">Start tracking one at a time</h2>
              <p className="mt-1 text-sm text-slate-400">
                Count what is physically in the store, enter it and press Start. Use Recount on a tracked item to correct its stock.
                {mode === "ALL" ? <span className="text-amber-300"> Mode is “All materials”, so these switches have no effect right now.</span> : null}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(["RAW", "CASTING"] as const).map((value) => (
                <Button key={value} type="button" variant={kind === value ? "default" : "outline"} onClick={() => setKind(value)} className={kind === value ? "" : "border-white/15 bg-transparent text-slate-200"}>
                  {value === "RAW" ? <Boxes className="mr-2 size-4" /> : <Layers className="mr-2 size-4" />}
                  {value === "RAW" ? `Raw materials (${rawMaterials.length})` : `Castings (${castings.length})`}
                </Button>
              ))}
            </div>
          </div>

          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or code" className="border-white/15 bg-[#07111f] pl-9 text-slate-100" />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={trackedOnly} onChange={(event) => setTrackedOnly(event.target.checked)} className="size-4 accent-orange-500" />
              Tracked only
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-white/10 text-left text-xs uppercase tracking-[.12em] text-slate-400">
                  <th className="py-3 pr-3">Material</th>
                  <th className="py-3 pr-3">Used in BOMs</th>
                  <th className="py-3 pr-3 text-right">Stock</th>
                  <th className="py-3 pr-3">Status</th>
                  <th className="py-3 text-right">Physical count / action</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center text-slate-500">No materials match.</td></tr>
                ) : visible.map((row) => (
                  <tr key={row.id} className="border-b border-white/5 align-middle">
                    <td className="py-3 pr-3">
                      <div className="font-medium">{row.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{row.code || "—"} · {row.unit}</div>
                    </td>
                    <td className="py-3 pr-3 text-slate-300">{row.bomUses ? `${row.bomUses} product${row.bomUses === 1 ? "" : "s"}` : <span className="text-slate-500">Not in any BOM</span>}</td>
                    <td className={`py-3 pr-3 text-right font-mono ${row.qtyOnHand < 0 ? "text-rose-300" : ""}`}>
                      {row.tracked || mode === "ALL" ? `${qty(row.qtyOnHand)} ${row.unit}` : <span className="text-slate-500">—</span>}
                    </td>
                    <td className="py-3 pr-3">
                      {row.tracked ? (
                        <span className="rounded-sm border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300" title={`Since ${dateLabel(row.trackingStartedAt)}`}>TRACKED</span>
                      ) : (
                        <span className="rounded-sm border border-white/15 px-2 py-0.5 font-mono text-[11px] text-slate-400">NOT TRACKED</span>
                      )}
                    </td>
                    <td className="py-3">
                      <div className="flex items-center justify-end gap-2">
                        <Input
                          type="number"
                          min={0}
                          step={kind === "CASTING" ? 1 : "any"}
                          inputMode="decimal"
                          value={counts[row.id] ?? ""}
                          onChange={(event) => setCounts((prev) => ({ ...prev, [row.id]: event.target.value }))}
                          placeholder={row.tracked ? qty(row.qtyOnHand) : "0"}
                          aria-label={`Physical count for ${row.name}`}
                          className="h-9 w-28 border-white/15 bg-[#07111f] text-right text-slate-100"
                        />
                        <Button size="sm" disabled={pending} onClick={() => start(row)}>
                          <PlayCircle className="mr-1.5 size-4" /> {row.tracked ? "Recount" : "Start"}
                        </Button>
                        {row.tracked ? (
                          <Button size="sm" variant="outline" disabled={pending} className="border-white/15 bg-transparent text-slate-200" onClick={() => run(() => stopStockTrackingAction({ kind, id: row.id }))}>
                            <StopCircle className="mr-1.5 size-4" /> Stop
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
    </section>
  );
}
