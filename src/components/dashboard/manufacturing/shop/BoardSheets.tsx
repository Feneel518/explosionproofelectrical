"use client";

import * as React from "react";
import { ArrowRight, Check, Hash, ThumbsDown, Undo2, Wrench } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addToAssemblyAction } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import { fmt } from "@/lib/shopfloor/format";
import type { AssemblyJob, Buildable } from "@/lib/shopfloor/queries";
import { canStart, cellLabel, nextPlace, STEP_LABEL, stepsAt, type Cell, type Step } from "@/lib/shopfloor/rules";
import { AssembleForm, LeaveForm } from "./AssemblyBoard";
import { PartBar, StepTrack } from "./BoardCards";
import { CountPieces, RejectForm, STEP_ICON, WorkForm, type FloorCasting, type Shared } from "./SectionBoard";
import { BigNumber, ItemPicture, SearchBox, useSearch, useShopAction } from "./ui";

/** What a drop, or a button on a card, asks for. */
export type Sheet =
  | { kind: "casting"; casting: FloorCasting; cell: Cell }
  | { kind: "move"; casting: FloorCasting; cell: Cell; to: Step | "stock" | "ready" }
  | { kind: "some" | "bad" | "count"; casting: FloorCasting; cell: Cell }
  | { kind: "pick"; casting: FloorCasting | null }
  | { kind: "start"; product: Buildable; casting: FloorCasting | null }
  | { kind: "job" | "finish" | "back"; job: AssemblyJob }
  | { kind: "add"; job: AssemblyJob; partId?: string };

/** One way a group of pieces can move: with its current work marked done, or not. */
export type Plan = { label: string; done: boolean; next: Step | null };

/** The choices for a drop. Empty when the pieces cannot go there. */
export function plansFor(casting: FloorCasting, cell: Cell, to: Step | "stock" | "ready"): Plan[] {
  const { place, work } = cell;
  if (place === "STOCK" || to === work) return [];
  if (!work) return to !== "stock" && to !== "ready" && stepsAt(place, casting).includes(to) ? [{ label: `Start ${STEP_LABEL[to].toLowerCase()}`, done: false, next: to }] : [];
  const after = nextPlace(place, work, casting);
  if (to === "ready") return after === "STOCK" ? [{ label: `${STEP_LABEL[work]} done`, done: true, next: null }] : [];
  if (to === "stock") return [{ label: `${STEP_LABEL[work]} done`, done: true, next: null }, { label: "Not done, put back", done: false, next: null }];
  return [
    ...(stepsAt(after, casting).includes(to) ? [{ label: `${STEP_LABEL[work]} done, start ${STEP_LABEL[to].toLowerCase()}`, done: true, next: to }] : []),
    ...(stepsAt(place, casting).includes(to) ? [{ label: `${STEP_LABEL[work]} not done, just move`, done: false, next: to }] : []),
  ];
}

export const pendingText = (casting: FloorCasting, cell: Cell) => {
  const names = stepsAt(cell.place, casting).map((step) => STEP_LABEL[step].toLowerCase());
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? "";
};

export function sheetTitle(sheet: Sheet): { title: string; description?: string; wide?: boolean } {
  switch (sheet.kind) {
    case "casting": return { title: sheet.casting.name, description: `${fmt(sheet.cell.qty)} here. ${cellLabel(sheet.cell)}.` };
    case "move": return { title: sheet.to === "stock" || sheet.to === "ready" ? sheet.casting.name : `Move to ${STEP_LABEL[sheet.to].toLowerCase()}`, description: `${sheet.casting.name}. ${fmt(sheet.cell.qty)} here.` };
    case "some": return { title: `${STEP_LABEL[sheet.cell.work!]} done`, description: `${sheet.casting.name}. ${fmt(sheet.cell.qty)} here.` };
    case "bad": return { title: "Bad pieces", description: `${sheet.casting.name}. ${fmt(sheet.cell.qty)} here.` };
    case "count": return { title: `Count ${sheet.casting.name}`, description: `${cellLabel(sheet.cell)}: the book says ${fmt(sheet.cell.qty)}.` };
    case "pick": return { title: "Put into assembly", description: sheet.casting ? `Which product is the ${sheet.casting.name} for?` : "Which product are you making?" };
    case "start": return { title: `Start ${sheet.product.title}`, wide: true };
    case "job": return { title: sheet.job.title, description: `${fmt(sheet.job.qty)} in assembly. Parts for ${fmt(sheet.job.canFinish)} are complete, counting stock.` };
    case "finish": return { title: "Assembly finished", description: `${sheet.job.title}. ${fmt(sheet.job.qty)} in assembly.` };
    case "back": return { title: "Put back in stock", description: `${sheet.job.title}. The parts go back to stock.` };
    case "add": return { title: "Add parts", description: `${sheet.job.title}. ${fmt(sheet.job.qty)} in assembly.` };
  }
}

type Props = Shared & { jobs: AssemblyJob[]; products: Buildable[]; go: (sheet: Sheet) => void; close: () => void; move: (casting: FloorCasting, cell: Cell, plan: Plan, qty: number) => void };

export function SheetBody({ sheet, ...props }: { sheet: Sheet } & Props) {
  const { close, workers, today } = props;
  switch (sheet.kind) {
    case "casting": return <CastingSheet {...sheet} {...props} />;
    case "move": return <MoveForm {...sheet} {...props} />;
    case "some": return <WorkForm {...props} casting={sheet.casting} place={sheet.cell.place} work={sheet.cell.work} step={sheet.cell.work!} waiting={sheet.cell.qty} />;
    case "bad": return <RejectForm {...props} casting={sheet.casting} place={sheet.cell.place} work={sheet.cell.work} waiting={sheet.cell.qty} />;
    case "count": return <CountPieces castingId={sheet.casting.id} place={sheet.cell.place} work={sheet.cell.work} today={today} close={close} />;
    case "pick": return <PickProduct casting={sheet.casting} {...props} />;
    case "start": {
      const part = sheet.product.parts.find((row) => row.id === sheet.casting?.id);
      return <AssembleForm product={sheet.product} possible={canStart(sheet.product.parts)} initialQty={part ? Math.floor(part.inStock / part.perUnit) : undefined} {...{ workers, today, close }} />;
    }
    case "job": return <JobSheet job={sheet.job} {...props} />;
    case "finish": case "back": return <LeaveForm job={sheet.job} back={sheet.kind === "back"} {...{ workers, today, close }} />;
    case "add": return <AddParts job={sheet.job} partId={sheet.partId} today={today} close={close} />;
  }
}

const Big = ({ icon: Icon, children, ...props }: React.ComponentProps<typeof Button> & { icon: typeof Check }) => <Button type="button" variant="outline" className="h-12 w-full justify-start gap-3 rounded-xl px-4 text-base" {...props}><Icon className="size-5" />{children}</Button>;

/** Everything that can be done without dragging, for phones and keyboards. */
function CastingSheet({ casting, cell, canWrite, go }: { casting: FloorCasting; cell: Cell } & Props) {
  const ready = cell.place === "STOCK";
  const steps = ready ? [] : stepsAt(cell.place, casting).filter((step) => step !== cell.work);
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <ItemPicture name={casting.name} photoUrl={casting.photoUrl} className="size-20 rounded-2xl text-lg" />
        <p className="text-4xl font-bold tracking-tight tabular-nums">{fmt(cell.qty)}<span className="ml-2 text-base font-normal text-muted-foreground">{cell.qty === 1 ? "piece" : "pieces"}</span></p>
      </div>
      <StepTrack casting={casting} cell={cell} />
      {canWrite && <div className="space-y-2">
        {cell.work && <Big icon={Check} variant="default" onClick={() => go({ kind: "some", casting, cell })}>{STEP_LABEL[cell.work]} done</Big>}
        {ready && <Big icon={Wrench} variant="default" onClick={() => go({ kind: "pick", casting })}>Put into assembly</Big>}
        {steps.map((step) => <Big key={step} icon={STEP_ICON[step]} onClick={() => go({ kind: "move", casting, cell, to: step })}>Move to {STEP_LABEL[step].toLowerCase()}</Big>)}
        {cell.work && <Big icon={Undo2} onClick={() => go({ kind: "move", casting, cell, to: "stock" })}>Take out of {STEP_LABEL[cell.work].toLowerCase()}</Big>}
        <div className="grid grid-cols-2 gap-2"><Big icon={ThumbsDown} onClick={() => go({ kind: "bad", casting, cell })}>Bad pieces</Big><Big icon={Hash} onClick={() => go({ kind: "count", casting, cell })}>Count</Big></div>
      </div>}
    </div>
  );
}

function MoveForm({ casting, cell, to, move }: { casting: FloorCasting; cell: Cell; to: Step | "stock" | "ready" } & Props) {
  const [qty, setQty] = React.useState(String(cell.qty));
  const count = Number(qty || 0);
  const plans = plansFor(casting, cell, to);
  const bad = count < 1 || count > cell.qty;
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); if (!bad && plans.length === 1) move(casting, cell, plans[0], count); }}>
      <BigNumber label="How many pieces?" value={qty} max={cell.qty} onChange={setQty} hint={count > 0 && count < cell.qty ? `${fmt(cell.qty - count)} stay where they are.` : undefined} />
      <div className="space-y-2">{plans.map((plan, index) => (
        <Button key={plan.label} type={plans.length === 1 ? "submit" : "button"} variant={index ? "outline" : "default"} disabled={bad} className="h-12 w-full rounded-xl text-base whitespace-normal" onClick={plans.length === 1 ? undefined : () => move(casting, cell, plan, count)}>
          {plan.done ? <Check strokeWidth={3} /> : plan.next ? <ArrowRight /> : <Undo2 />}{plan.label}
        </Button>
      ))}</div>
    </form>
  );
}

function PickProduct({ casting, jobs, products, go }: { casting: FloorCasting | null } & Props) {
  const running = casting ? jobs.filter((job) => job.missing.some((part) => part.id === casting.id && part.inStock > 0)) : [];
  const uses = casting ? products.filter((product) => product.parts.some((part) => part.id === casting.id)) : products.filter((product) => canStart(product.parts) !== 0);
  const { query, setQuery, found } = useSearch(uses, (row) => row.title);
  const option = "flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-ring";
  return (
    <div className="max-h-[65dvh] space-y-5 overflow-y-auto pr-1">
      {running.length > 0 && <section className="space-y-2"><h3 className="text-sm font-medium">Add to one already in assembly</h3>{running.map((job) => {
        const part = job.parts.find((row) => row.id === casting!.id)!;
        return <button key={job.variantId} type="button" className={option} onClick={() => go({ kind: "add", job, partId: casting!.id })}><ItemPicture name={job.title} photoUrl={job.photoUrl} /><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{job.title}</span><span className="block text-xs text-[#ffd09b]">{fmt(part.need - part.held)} more needed for {fmt(job.qty)}</span></span><ArrowRight className="size-4 shrink-0" /></button>;
      })}</section>}
      <section className="space-y-2">
        {running.length > 0 && <h3 className="text-sm font-medium">Or start new ones</h3>}
        {uses.length > 8 && <SearchBox label="Search products" value={query} onChange={setQuery} />}
        {found.slice(0, 40).map((product) => <button key={product.variantId} type="button" className={option} onClick={() => go({ kind: "start", product, casting })}><ItemPicture name={product.title} photoUrl={product.photoUrl} /><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{product.title}</span>{product.ordered > 0 && <span className="block text-xs text-muted-foreground">{fmt(product.ordered)} on order</span>}</span><ArrowRight className="size-4 shrink-0" /></button>)}
        {!uses.length && <p className="text-sm text-muted-foreground">{casting ? `${casting.name} is not in any parts list yet. Add it under Castings → Use in products.` : "No product has a casting ready. Finish the work on a casting first, or make a parts list."}</p>}
      </section>
    </div>
  );
}

function JobSheet({ job, canWrite, go }: { job: AssemblyJob } & Props) {
  return (
    <div className="space-y-5">
      <ul className="max-h-[45dvh] space-y-3 overflow-y-auto pr-1">{job.parts.map((part) => <PartBar key={part.key} part={part} />)}</ul>
      {canWrite && <div className="space-y-2">
        {job.missing.some((part) => part.inStock > 0) && <Big icon={Wrench} variant="default" onClick={() => go({ kind: "add", job })}>Add parts that are ready</Big>}
        <Big icon={Check} disabled={job.canFinish < 1} onClick={() => go({ kind: "finish", job })}>Finished</Big>
        <Big icon={Undo2} onClick={() => go({ kind: "back", job })}>Put back in stock</Big>
      </div>}
    </div>
  );
}

function AddParts({ job, partId, today, close }: { job: AssemblyJob; partId?: string; today: string; close: () => void }) {
  const { pending, run } = useShopAction();
  const parts = job.missing.filter((part) => !partId || part.id === partId).map((part) => {
    const casting = job.parts.find((row) => row.id === part.id)?.type === "CASTING";
    return { ...part, casting, most: casting ? Math.floor(Math.min(part.qty, part.inStock)) : Math.min(part.qty, part.inStock) };
  });
  const [values, setValues] = React.useState<Record<string, string>>(() => Object.fromEntries(parts.map((part) => [part.id, String(part.most)])));
  const chosen = parts.map((part) => ({ id: part.id, qty: Number(values[part.id] || 0), most: part.most }));
  const wrong = chosen.some((part) => part.qty > part.most) || !chosen.some((part) => part.qty > 0);
  const set = (id: string, value: string) => setValues((now) => ({ ...now, [id]: value }));
  const [only] = parts;
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); run(() => addToAssemblyAction({ date: today, variantId: job.variantId, parts: chosen.filter((part) => part.qty > 0).map(({ id, qty }) => ({ id, qty })) }), close); }}>
      {!only ? <p className="text-sm text-muted-foreground">Every part is already there.</p>
        : partId ? <BigNumber label={`How many ${only.name}?`} value={values[only.id]} max={only.most} decimals={!only.casting} onChange={(value) => set(only.id, value)} hint={`${fmt(only.qty)} more needed, ${fmt(only.inStock)} ready.`} />
        : <ul className="max-h-[50dvh] divide-y overflow-y-auto pr-1">{parts.map((part) => (
          <li key={part.id} className="flex items-center gap-3 py-3">
            <label htmlFor={`add-${part.id}`} className="min-w-0 flex-1"><span className="block text-sm font-medium">{part.name}</span><span className={`block text-xs ${Number(values[part.id] || 0) > part.most ? "text-[#ffa6ad]" : "text-muted-foreground"}`}>{fmt(part.qty)} needed, {fmt(part.inStock)} ready{part.coming > 0 && `, ${fmt(part.coming)} in work`}</span></label>
            <Input id={`add-${part.id}`} inputMode={part.casting ? "numeric" : "decimal"} disabled={part.most <= 0} value={values[part.id]} aria-invalid={Number(values[part.id] || 0) > part.most} onChange={(event) => set(part.id, event.target.value.replace(part.casting ? /\D/g : /[^\d.]/g, "").slice(0, 10))} className="h-11 w-24 text-center text-base font-semibold tabular-nums" />
          </li>
        ))}</ul>}
      <Button type="submit" className="h-12 w-full rounded-xl text-base" disabled={pending || wrong}>{pending ? "Saving…" : "Add to assembly"}</Button>
    </form>
  );
}

