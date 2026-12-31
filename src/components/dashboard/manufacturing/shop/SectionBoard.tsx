"use client";

import * as React from "react";
import { Drill, Hash, PaintRoller, Settings2, ThumbsDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { countAction, doWorkAction, rejectCastingAction } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import { fmt } from "@/lib/shopfloor/format";
import type { CastingInfo, FloorPieces, Metal } from "@/lib/shopfloor/queries";
import { kg, PLACE_LABEL, STEP_LABEL, stepsAt, type Place, type Step } from "@/lib/shopfloor/rules";
import { Empty, Panel, Row, Rows } from "./Layout";
import { ActionDialog, BigNumber, Choice, emptyExtra, ItemPicture, MoreDetails, MoreMenu, SaveButton, SearchBox, useSearch, useShopAction } from "./ui";

export type FloorCasting = CastingInfo & { pieces: FloorPieces; makerIds: string[] };
type Shared = { makers: { id: string; name: string }[]; metals: Metal[]; workers: string[]; today: string; canWrite: boolean };
const STEP_ICON: Record<Step, typeof Drill> = { MACHINING: Settings2, DRILLING: Drill, PAINTING: PaintRoller };
const REASONS = ["Blow hole", "Crack", "Wrong size", "Broken in work"];

const TABS: { key: string; title: string; places: Place[]; empty: string }[] = [
  { key: "work", title: "Machine & drill", places: ["NEW", "MACHINED", "DRILLED"], empty: "Nothing to machine or drill." },
  { key: "paint", title: "Paint", places: ["PAINT"], empty: "Nothing to paint." },
  { key: "stock", title: "Stock", places: ["STOCK"], empty: "No castings in stock." },
];

const ASSEMBLY = "assembly";

/** Castings by section, then assembly, which works by product. `none` shows while there are no castings at all. */
export function SectionBoard({ castings, tab, assembly, inAssembly, none, ...shared }: { castings: FloorCasting[]; tab?: string; assembly: React.ReactNode; inAssembly: number; none: React.ReactNode } & Shared) {
  const [open, setOpen] = React.useState(tab === ASSEMBLY || TABS.some((row) => row.key === tab) ? tab! : "work");
  const { query, setQuery, found } = useSearch(castings, (row) => row.name);
  return (
    <Tabs value={open} onValueChange={setOpen} className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList className="w-full max-sm:grid max-sm:h-auto! max-sm:grid-cols-2 sm:w-fit">
          {TABS.map(({ key, title, places }) => <TabsTrigger key={key} value={key} className="max-sm:h-11 sm:px-4">{title}<span className="tabular-nums opacity-80">{fmt(castings.reduce((sum, row) => sum + places.reduce((all, place) => all + Math.max(0, row.pieces[place]), 0), 0))}</span></TabsTrigger>)}
          <TabsTrigger value={ASSEMBLY} className="max-sm:h-11 sm:px-4">Assembly<span className="tabular-nums opacity-80">{fmt(inAssembly)}</span></TabsTrigger>
        </TabsList>
        {castings.length > 6 && open !== ASSEMBLY && <div className="w-full sm:w-72"><SearchBox label="Search castings" value={query} onChange={setQuery} /></div>}
      </div>
      {TABS.map(({ key, places, empty }) => {
        const rows = found.flatMap((casting) => places.filter((place) => casting.pieces[place] > 0).map((place) => ({ casting, place })));
        return <TabsContent key={key} value={key}><Panel>{rows.length ? <Rows>{rows.map(({ casting, place }) => <PieceRow key={casting.id + place} casting={casting} place={place} {...shared} />)}</Rows> : castings.length ? <Empty>{query ? `Nothing found for “${query}”.` : empty}</Empty> : none}</Panel></TabsContent>;
      })}
      <TabsContent value={ASSEMBLY}>{assembly}</TabsContent>
    </Tabs>
  );
}

function PieceRow({ casting, place, ...shared }: { casting: FloorCasting; place: Place } & Shared) {
  const waiting = casting.pieces[place];
  return (
    <Row picture={<ItemPicture name={casting.name} photoUrl={casting.photoUrl} />} title={casting.name} note={PLACE_LABEL[place]} figure={fmt(waiting)} figureNote={waiting === 1 ? "piece" : "pieces"} actionsClass={place === "STOCK" ? undefined : place === "PAINT" ? "sm:w-48" : "sm:w-[22rem]"} actions={shared.canWrite && <>
      {stepsAt(place).map((step) => {
        const Icon = STEP_ICON[step];
        return (
          <ActionDialog key={step} title={`${STEP_LABEL[step]} done`} description={`${casting.name}. ${waiting} waiting.`} trigger={<Button variant="outline" className="h-11 min-w-0 flex-1 px-2 sm:flex-none sm:px-3"><Icon className="hidden sm:block" />{STEP_LABEL[step]} done</Button>}>
            {(close) => <WorkForm {...{ casting, place, step, waiting, close, ...shared }} />}
          </ActionDialog>
        );
      })}
      <MoreMenu label={casting.name} items={[
        { label: "Bad pieces", icon: ThumbsDown, dialog: (opener) => <ActionDialog {...opener} title="Bad pieces" description={`${casting.name}. ${waiting} here.`}>{(close) => <RejectForm {...{ casting, place, waiting, close, ...shared }} />}</ActionDialog> },
        { label: "Count", icon: Hash, dialog: (opener) => <ActionDialog {...opener} title={`Count ${casting.name}`} description={`${PLACE_LABEL[place]}: the book says ${waiting}.`}>{(close) => <CountPieces castingId={casting.id} place={place} today={shared.today} close={close} />}</ActionDialog> },
      ]} />
    </>} />
  );
}

export function CountPieces({ castingId, place, today, close }: { castingId: string; place: Place; today: string; close: () => void }) {
  const { pending, run } = useShopAction();
  const [counted, setCounted] = React.useState("");
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); run(() => countAction({ date: today, castingMasterId: castingId, place, counted: Number(counted) }), close); }}>
      <BigNumber label="Pieces you counted" value={counted} onChange={setCounted} />
      <SaveButton pending={pending} disabled={counted === ""}>Save count</SaveButton>
    </form>
  );
}

type Bad = { qty: string; weight: string; weightTouched: boolean; to: string; reason: string | null };
function useBad(casting: FloorCasting, makers: Shared["makers"], metals: Metal[]) {
  const known = makers.filter((maker) => casting.makerIds.includes(maker.id));
  const [bad, setBad] = React.useState<Bad>({ qty: "", weight: "", weightTouched: false, to: known.length === 1 ? `m:${known[0].id}` : "", reason: null });
  const qty = Number(bad.qty || 0);
  const weight = bad.weightTouched ? bad.weight : casting.usualWeightKg && qty ? String(kg(casting.usualWeightKg * qty)) : "";
  const scrap = metals.find((metal) => /scrap/i.test(metal.name)) ?? null;
  const value = !qty || !bad.to ? null : { qty, weightKg: Number(weight || 0), reason: bad.reason, ...(bad.to === "scrap" ? { to: "SCRAP" as const, rawMaterialId: scrap && Number(weight) > 0 ? scrap.id : null } : { to: "MAKER" as const, makerId: bad.to.slice(2) }) };
  return { bad, setBad, weight, value, scrap, options: known.length ? known : makers };
}

function BadFields({ state: { bad, setBad, weight, scrap, options }, max }: { state: ReturnType<typeof useBad>; max: number }) {
  const set = (patch: Partial<Bad>) => setBad((now) => ({ ...now, ...patch }));
  return (
    <div className="space-y-5 rounded-lg bg-muted p-4">
      <BigNumber label="Bad pieces" value={bad.qty} max={max} onChange={(qty) => set({ qty })} />
      <Choice label="Where do they go?" value={bad.to || null} onChange={(to) => set({ to })} options={[
        ...options.map((maker) => ({ value: `m:${maker.id}`, label: `Back to ${maker.name}`, sub: "Bad casting" })),
        { value: "scrap", label: scrap ? `Our ${scrap.name}` : "Throw away", sub: "Spoiled in our shop" },
      ]} />
      <BigNumber label="Their weight" decimals unit="kg" value={weight} onChange={(value) => set({ weight: value, weightTouched: true })} hint={bad.weightTouched ? undefined : "Filled from the usual weight. Change it if you weighed them."} />
      <Choice label="What is wrong?" value={bad.reason} onChange={(reason) => set({ reason })} options={REASONS.map((reason) => ({ value: reason, label: reason }))} />
    </div>
  );
}

function WorkForm({ casting, place, step, waiting, makers, metals, workers, today, close }: { casting: FloorCasting; place: Place; step: Step; waiting: number; close: () => void } & Shared) {
  const { pending, run } = useShopAction();
  const [good, setGood] = React.useState("");
  const [showBad, setShowBad] = React.useState(false);
  const [extra, setExtra] = React.useState(() => emptyExtra(today));
  const state = useBad(casting, makers, metals);
  const done = Number(good || 0);
  const badQty = showBad ? Number(state.bad.qty || 0) : 0;
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); run(() => doWorkAction({ ...extra, castingMasterId: casting.id, place, step, goodQty: done, bad: showBad ? state.value : null }), close); }}>
      <BigNumber label="Good pieces done" value={good} max={waiting - badQty} onChange={setGood} />
      {showBad ? <BadFields state={state} max={waiting - done} /> : <Button type="button" variant="outline" className="w-full" onClick={() => setShowBad(true)}><ThumbsDown className="size-4" />Some are bad</Button>}
      <MoreDetails value={extra} onChange={setExtra} today={today} workers={workers} />
      <SaveButton pending={pending} disabled={done + badQty <= 0 || done + badQty > waiting || (badQty > 0 && !state.value)}>Save</SaveButton>
    </form>
  );
}

function RejectForm({ casting, place, waiting, makers, metals, today, close }: { casting: FloorCasting; place: Place; waiting: number; close: () => void } & Shared) {
  const { pending, run } = useShopAction();
  const state = useBad(casting, makers, metals);
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); const { value } = state; if (value) run(() => rejectCastingAction({ date: today, castingMasterId: casting.id, place, ...value }), close); }}>
      <BadFields state={state} max={waiting} />
      <SaveButton pending={pending} disabled={!state.value || state.value.qty > waiting}>Save bad pieces</SaveButton>
    </form>
  );
}
