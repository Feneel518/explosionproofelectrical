"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ThumbsDown, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { receiveCastingsAction } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import { fmt, fmtKg, fmtRs } from "@/lib/shopfloor/format";
import type { CastingInfo } from "@/lib/shopfloor/queries";
import { castingAmount, kg, weightChange, type CastingTerms, type RateBasis } from "@/lib/shopfloor/rules";
import type { MakerSetup } from "./MetalForms";
import { BigNumber, Choice, emptyExtra, ItemPicture, MoreDetails, SaveButton, SearchBox, useSearch, useShopAction } from "./ui";

type Line = { key: string; casting: CastingInfo; good: string; goodKg: string; bad: string; badKg: string; showBad: boolean; ready: boolean; ownMaterial: boolean; rateBasis: RateBasis; rate: string; materialRate: string };

export function ReceiveCastings({ maker, balanceKg, castings, terms, today }: { maker: MakerSetup; balanceKg: number; castings: CastingInfo[]; terms: Record<string, CastingTerms>; today: string }) {
  const router = useRouter();
  const { pending, run } = useShopAction();
  const [lines, setLines] = React.useState<Line[]>([]);
  const [extra, setExtra] = React.useState(() => emptyExtra(today));
  const { query, setQuery, found } = useSearch(castings, (row) => row.search);
  const vendor = maker.kind === "VENDOR";
  const set = (key: string, patch: Partial<Line>) => setLines((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const add = (casting: CastingInfo) => {
    const last = terms[casting.id];
    setLines((rows) => rows.some((row) => row.casting.id === casting.id) ? rows : [...rows, {
      key: casting.id, casting, good: "", goodKg: "", bad: "", badKg: "", showBad: false, ready: false,
      ownMaterial: vendor || (last?.ownMaterial ?? false), rateBasis: last?.rateBasis ?? maker.rateBasis, rate: String(last?.rate ?? maker.defaultRate), materialRate: last?.materialRatePerKg ? String(last.materialRatePerKg) : "",
    }]);
    setQuery("");
  };
  const work = lines.map((line) => {
    const good = Number(line.good || 0), goodKg = Number(line.goodKg || 0), bad = Number(line.bad || 0);
    const ownMaterial = vendor || line.ownMaterial;
    const weightNeeded = !(vendor && line.rateBasis === "PIECE");
    return {
      line, good, goodKg, bad, ownMaterial,
      perPiece: good && goodKg ? kg(goodKg / good) : 0,
      amount: castingAmount(good, goodKg, { ownMaterial, rateBasis: line.rateBasis, rate: Number(line.rate || 0), materialRatePerKg: vendor ? 0 : Number(line.materialRate || 0) }).total,
      done: (good > 0 || bad > 0) && (!good || !weightNeeded || goodKg > 0),
    };
  });
  const usedKg = kg(work.reduce((sum, row) => sum + (row.ownMaterial ? 0 : row.goodKg), 0));
  const left = kg(balanceKg - usedKg);

  return (
    <form className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]" onSubmit={(event) => {
      event.preventDefault();
      run(() => receiveCastingsAction({ ...extra, makerId: maker.id, lines: work.map(({ line, good, goodKg, bad, ownMaterial }) => ({
        castingMasterId: line.casting.id, goodQty: good, goodKg, badQty: line.showBad ? bad : 0, badKg: line.showBad ? Number(line.badKg || 0) : 0,
        ready: line.ready, ownMaterial, rateBasis: line.rateBasis, rate: Number(line.rate || 0), materialRatePerKg: Number(line.materialRate || 0),
      })) }), () => router.push(`/dashboard/manufacturing/foundry/${maker.id}`));
    }}>
      <div className="space-y-5">
        {work.map(({ line, good, goodKg, bad, perPiece, amount }) => {
          const change = weightChange(perPiece, line.casting.usualWeightKg);
          return (
            <section key={line.key} className="space-y-6 rounded-xl border bg-card p-5" aria-label={line.casting.name}>
              <header className="flex items-center gap-3">
                <ItemPicture name={line.casting.name} photoUrl={line.casting.photoUrl} />
                <div className="min-w-0 flex-1"><h2 className="font-semibold">{line.casting.name}</h2><p className="text-sm text-muted-foreground">{line.casting.usualWeightKg ? `Usually ${fmt(line.casting.usualWeightKg)} kg each` : "No usual weight yet"}</p></div>
                <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${line.casting.name}`} onClick={() => setLines((rows) => rows.filter((row) => row.key !== line.key))}><X /></Button>
              </header>
              <div className="grid gap-4 md:grid-cols-2">
                <BigNumber label="Good pieces" value={line.good} onChange={(value) => set(line.key, { good: value })} />
                <BigNumber label="Weight of good pieces" decimals unit="kg" value={line.goodKg} onChange={(value) => set(line.key, { goodKg: value })} hint={line.casting.usualWeightKg && good ? `Should be about ${fmtKg(line.casting.usualWeightKg * good)}` : undefined} />
              </div>
              {perPiece > 0 && (
                <p role="status" className={`flex items-center gap-2 rounded-lg p-3 text-sm ${change?.alert ? "text-[#ffa6ad] bg-muted" : "bg-muted"}`}>
                  {change?.alert && <AlertTriangle className="size-5 shrink-0" />}
                  <span><strong>{fmt(perPiece)} kg each</strong>{change ? change.percent === 0 ? ". Same as usual." : `. ${Math.abs(change.percent)}% ${change.percent > 0 ? "heavier" : "lighter"} than usual.${change.alert ? " Check the weight and count." : ""}` : "."}</span>
                </p>
              )}
              {line.showBad ? (
                <div className="space-y-4 rounded-lg bg-muted p-4">
                  <p className="text-sm">Bad pieces go back to {maker.name}. He is not paid for them{line.ownMaterial || vendor ? "" : ", and the metal stays on his balance"}.</p>
                  <div className="grid gap-4 md:grid-cols-2">
                    <BigNumber label="Bad pieces" value={line.bad} onChange={(value) => set(line.key, { bad: value })} />
                    <BigNumber label="Weight of bad pieces (optional)" decimals unit="kg" value={line.badKg} onChange={(value) => set(line.key, { badKg: value })} />
                  </div>
                  <Button type="button" size="sm" variant="ghost" onClick={() => set(line.key, { showBad: false, bad: "", badKg: "" })}>No bad pieces</Button>
                </div>
              ) : <Button type="button" variant="outline" onClick={() => set(line.key, { showBad: true })}><ThumbsDown className="size-4" />Some are bad</Button>}
              <div className="grid gap-4 md:grid-cols-2">
                <Choice label="Condition" value={line.ready ? "ready" : "work"} onChange={(value) => set(line.key, { ready: value === "ready" })} options={[{ value: "work", label: "Needs work", sub: "Goes to sections" }, { value: "ready", label: "Ready to assemble", sub: "Goes to stock" }]} />
                {!vendor && <Choice label="Whose metal?" value={line.ownMaterial ? "his" : "ours"} onChange={(value) => set(line.key, { ownMaterial: value === "his" })} options={[{ value: "ours", label: "Our metal" }, { value: "his", label: "His metal", sub: "We pay for it" }]} />}
              </div>
              <details open={line.ownMaterial && !vendor ? true : undefined}>
                <summary className="cursor-pointer text-sm">Rate ₹{line.rate || 0} per {line.rateBasis === "KG" ? "kg" : "piece"} · <strong>{fmtRs(amount)}</strong></summary>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  <BigNumber label={line.rateBasis === "KG" ? "Rate for 1 kg" : "Rate for 1 piece"} decimals unit="₹" value={line.rate} onChange={(value) => set(line.key, { rate: value })} />
                  <Choice label="Paid by" value={line.rateBasis} onChange={(value) => set(line.key, { rateBasis: value })} options={[{ value: "KG", label: "Weight" }, { value: "PIECE", label: "Piece" }]} />
                  {line.ownMaterial && !vendor && <BigNumber label="His metal, price for 1 kg" decimals unit="₹" value={line.materialRate} onChange={(value) => set(line.key, { materialRate: value })} />}
                </div>
              </details>
              {(good > 0 || bad > 0) && goodKg === 0 && good > 0 && !(vendor && line.rateBasis === "PIECE") && <p className="text-sm text-[#ffd09b]">Enter the weight too.</p>}
            </section>
          );
        })}
        <section className="space-y-4 rounded-xl border bg-card p-5">
          <h2 className="font-semibold">{lines.length ? "Add another casting" : "Which casting came?"}</h2>
          {castings.length > 8 && <SearchBox label="Search castings" value={query} onChange={setQuery} />}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {found.filter((row) => !lines.some((line) => line.key === row.id)).slice(0, 30).map((row) => (
              <button key={row.id} type="button" onClick={() => add(row)} className="flex min-h-14 items-center gap-3 rounded-lg border p-2 pr-3 text-left text-sm hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-ring"><ItemPicture name={row.name} photoUrl={row.photoUrl} className="size-9" />{row.name}</button>
            ))}
          </div>
          {!castings.length ? <p className="text-sm text-muted-foreground">No castings yet. Add them on the Castings page.</p> : !found.length && <p className="text-sm text-muted-foreground">Nothing found for “{query}”.</p>}
        </section>
      </div>

      <aside className="h-fit space-y-5 rounded-xl border bg-card p-5 xl:sticky xl:top-4">
        <h2 className="font-semibold">Total</h2>
        <dl className="grid grid-cols-2 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Good pieces</dt><dd className="text-right font-semibold tabular-nums">{fmt(work.reduce((sum, row) => sum + row.good, 0))}</dd>
          <dt className="text-muted-foreground">Good weight</dt><dd className="text-right font-semibold tabular-nums">{fmtKg(work.reduce((sum, row) => sum + row.goodKg, 0))}</dd>
          <dt className="text-muted-foreground">To pay</dt><dd className="text-right font-semibold tabular-nums">{fmtRs(work.reduce((sum, row) => sum + row.amount, 0))}</dd>
          {!vendor && <><dt className="text-muted-foreground">He had</dt><dd className="text-right tabular-nums">{fmtKg(balanceKg)}</dd><dt className="text-muted-foreground">Left with him</dt><dd className={`text-right font-semibold tabular-nums ${left < 0 ? "text-[#ffa6ad]" : ""}`}>{fmtKg(left)}</dd></>}
        </dl>
        {!vendor && left < 0 && usedKg > 0 && <p role="alert" className="rounded-lg text-[#ffa6ad] bg-muted p-3 text-sm">This is more than the metal he had. If he used his own, choose “His metal”.</p>}
        <MoreDetails value={extra} onChange={setExtra} today={today} billNo />
        <SaveButton pending={pending} disabled={!work.length || work.some((row) => !row.done)}>Save castings</SaveButton>
      </aside>
    </form>
  );
}
