"use client";

import * as React from "react";
import Link from "next/link";
import { Check, PackageCheck, ThumbsDown, Undo2, Wrench } from "lucide-react";

import { Button } from "@/components/ui/button";
import { assembleAction, finishAssemblyAction, putBackAssemblyAction, rejectPartAction, startAssemblyAction } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import { fmt, fmtDay } from "@/lib/shopfloor/format";
import type { AssemblyJob, BuildPart, Buildable } from "@/lib/shopfloor/queries";
import { canMake, canStart } from "@/lib/shopfloor/rules";
import { Empty, Panel, Row, Rows } from "./Layout";
import { ActionDialog, BigNumber, Choice, emptyExtra, ItemPicture, MoreDetails, MoreMenu, SaveButton, SearchBox, useSearch, useShopAction } from "./ui";

/** Everything for assembly, on its own page and as a section. */
export function AssemblyWork({ jobs, products, ...shared }: { jobs: AssemblyJob[]; products: Buildable[]; workers: string[]; today: string; canWrite: boolean }) {
  return (
    <div className="space-y-6">
      {jobs.length > 0 && <InAssembly jobs={jobs} {...shared} />}
      {products.length ? <AssemblyBoard products={products} {...shared} /> : (
        <Panel><Empty><p>Make a parts list for each product first. It says which castings and bought parts go into one piece.</p>{shared.canWrite && <Button asChild variant="outline" className="mt-5"><Link href="/dashboard/manufacturing/bom/new">New parts list</Link></Button>}</Empty></Panel>
      )}
    </div>
  );
}

/** Started and not finished yet: one line for each product and wattage. */
function InAssembly({ jobs, workers, today, canWrite }: { jobs: AssemblyJob[]; workers: string[]; today: string; canWrite: boolean }) {
  return (
    <Panel title="In assembly now" action={<span className="text-sm text-muted-foreground tabular-nums">{fmt(jobs.reduce((sum, job) => sum + job.qty, 0))} pieces</span>}>
      <Rows>{jobs.map((job) => (
        <Row key={job.variantId} picture={<ItemPicture name={job.title} photoUrl={job.photoUrl} />} title={job.title} note={`Started ${fmtDay(job.since)}${job.canFinish < job.qty ? `, ${fmt(job.canFinish)} can be finished now` : ""}`} figure={fmt(job.qty)} figureNote="in assembly"
          actions={canWrite && <>
            <ActionDialog title="Assembly finished" description={`${job.title}. ${fmt(job.qty)} in assembly.`} trigger={<Button variant="outline" className="h-11 flex-1 px-4 sm:flex-none" disabled={job.canFinish < 1}><Check />Finished</Button>}>{(close) => <LeaveForm {...{ job, workers, today, close }} />}</ActionDialog>
            <MoreMenu label={job.title} items={[
              { label: "Put back", icon: Undo2, dialog: (opener) => <ActionDialog {...opener} title="Put back in stock" description={`${job.title}. The parts go back to stock, and can be used for another wattage.`}>{(close) => <LeaveForm back {...{ job, workers, today, close }} />}</ActionDialog> },
            ]} />
          </>}>
          {job.missing.length > 0 && (
            <div className="mt-3 text-sm sm:pl-15">
              <p className="text-[#ffd09b]">Still needed</p>
              <ul className="mt-1 space-y-1 text-muted-foreground">{job.missing.map((part) => <li key={part.name}>{fmt(part.qty)} {part.name}: {fmt(part.inStock)} in stock{part.coming > 0 && `, ${fmt(part.coming)} in sections`}</li>)}</ul>
            </div>
          )}
        </Row>
      ))}</Rows>
    </Panel>
  );
}

export function LeaveForm({ job, back, workers, today, close }: { job: AssemblyJob; back?: boolean; workers: string[]; today: string; close: () => void }) {
  const { pending, run } = useShopAction();
  const [qty, setQty] = React.useState("");
  const [extra, setExtra] = React.useState(() => emptyExtra(today));
  const count = Number(qty || 0);
  const max = back ? job.qty : job.canFinish;
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); run(() => (back ? putBackAssemblyAction : finishAssemblyAction)({ ...extra, variantId: job.variantId, qty: count }), close); }}>
      <BigNumber label={back ? "How many to put back?" : "How many are finished?"} value={qty} max={max} onChange={setQty} />
      <MoreDetails value={extra} onChange={setExtra} today={today} workers={workers} />
      <SaveButton pending={pending} disabled={count < 1 || count > max}>{back ? `Put ${count || ""} back` : `Save ${count || ""} finished`}</SaveButton>
    </form>
  );
}

function AssemblyBoard({ products, workers, today, canWrite }: { products: Buildable[]; workers: string[]; today: string; canWrite: boolean }) {
  const { query, setQuery, found } = useSearch(products, (row) => `${row.title} ${row.parts.map((part) => part.name).join(" ")}`);
  return (
    <div className="space-y-4">
      {products.length > 3 && <div className="sm:w-80"><SearchBox label="Search a product or part" value={query} onChange={setQuery} /></div>}
      <Panel title="Start assembly">
        {found.length ? <Rows>{found.slice(0, 60).map((product) => {
          const possible = canMake(product.parts), startable = canStart(product.parts);
          const toMake = Math.max(0, product.ordered - product.finished - product.inAssembly);
          const pieces = Math.max(1, toMake);
          const short = product.parts.filter((part) => part.counted && part.inStock < part.perUnit * pieces).length;
          return (
            <Row key={product.variantId} picture={<ItemPicture name={product.title} photoUrl={product.photoUrl} />} title={product.title}
              note={`${fmt(product.finished)} ready${product.inAssembly ? `, ${fmt(product.inAssembly)} in assembly` : ""}${toMake ? `, ${fmt(toMake)} more needed for orders` : ""}`} figure={possible == null ? "–" : fmt(possible)} figureNote={possible == null ? "parts not counted" : "can be made now"}
              actions={canWrite && <>
                <ActionDialog wide title={`Start ${product.title}`} trigger={<Button variant="outline" className="h-11 flex-1 px-4 sm:flex-none" disabled={startable === 0}><Wrench />Start</Button>}>{(close) => <AssembleForm {...{ product, possible: startable, workers, today, close }} />}</ActionDialog>
                <MoreMenu label={product.title} items={[
                  { label: "Already assembled", icon: PackageCheck, dialog: (opener) => <ActionDialog wide {...opener} title={`Assembled ${product.title}`} description="For pieces made in one go, without pressing Start first.">{(close) => <AssembleForm done {...{ product, possible, workers, today, close }} />}</ActionDialog> },
                ]} />
              </>}>
              <details className="mt-3 text-sm sm:pl-15">
                <summary className={`w-fit cursor-pointer ${short ? "text-[#ffd09b]" : "text-muted-foreground"} hover:text-foreground`}>{short ? `${short} of ${product.parts.length} parts short` : `${product.parts.length} ${product.parts.length === 1 ? "part" : "parts"}${possible == null ? "" : ", none short"}`}</summary>
                <div className="max-w-2xl space-y-4 pt-4 pb-2">
                  <PartList parts={product.parts} pieces={pieces} />
                  <Link href={`/dashboard/manufacturing/bom/${product.bomId}/edit`} className="inline-block text-muted-foreground underline underline-offset-4 hover:text-foreground">Change parts list</Link>
                </div>
              </details>
            </Row>
          );
        })}</Rows> : <Empty>Nothing found for “{query}”.</Empty>}
      </Panel>
      {found.length > 60 && <p className="text-sm text-muted-foreground">Showing 60 of {found.length}. Search to find the rest.</p>}
    </div>
  );
}

/** What is in stock against what is needed. Only a shortage is coloured. With `pick`, each counted part can be left in stock for now. */
function PartList({ parts, pieces, pick }: { parts: BuildPart[]; pieces: number; pick?: { left: string[]; toggle: (id: string) => void } }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-muted-foreground"><tr><th className="pb-2 font-normal">Part</th><th className="pb-2 text-right font-normal">Needed for {fmt(pieces)}</th><th className="pb-2 pl-4 text-right font-normal">In stock</th></tr></thead>
      <tbody>{parts.map((part) => {
        const need = part.perUnit * pieces;
        const left = Boolean(pick?.left.includes(part.id));
        const short = part.counted && !left ? Math.max(0, need - part.inStock) : 0;
        const name = <>{part.name}{left && <span className="block text-xs text-muted-foreground">Stays in stock for now</span>}{short > 0 && <span className="text-[#ffd09b] block text-xs">{fmt(short)} short{part.coming > 0 && `, ${fmt(part.coming)} still in sections`}</span>}</>;
        return <tr key={part.key} className="border-t"><td className="py-2.5 break-words">{pick && part.counted ? <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="size-5 shrink-0" checked={!left} onChange={() => pick.toggle(part.id)} /><span className="min-w-0">{name}</span></label> : name}</td><td className="py-2.5 text-right align-top tabular-nums">{fmt(need)}</td><td className={`py-2.5 pl-4 text-right align-top tabular-nums ${short ? "text-[#ffd09b]" : ""}`}>{part.counted ? fmt(part.inStock) : "Not counted"}</td></tr>;
      })}</tbody>
    </table>
  );
}

export function AssembleForm({ product, done, initialQty, possible: most, workers, today, close }: { product: Buildable; done?: boolean; initialQty?: number; possible: number | null; workers: string[]; today: string; close: () => void }) {
  const { pending, run } = useShopAction();
  const [qty, setQty] = React.useState(initialQty ? String(initialQty) : "");
  const [extra, setExtra] = React.useState(() => emptyExtra(today));
  const [left, setLeft] = React.useState<string[]>([]);
  const count = Number(qty || 0);
  const taken = product.parts.filter((part) => part.counted && !left.includes(part.id));
  const possible = done || most == null ? most : canStart(taken);
  const whole = canMake(product.parts);
  const waits = !done && count > 0 && (left.length > 0 || (whole != null && count > whole)) && (possible == null || count <= possible);
  const toggle = (id: string) => setLeft((now) => (now.includes(id) ? now.filter((row) => row !== id) : [...now, id]));
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); const input = { ...extra, variantId: product.variantId, qty: count }; run(() => (done ? assembleAction(input) : startAssemblyAction({ ...input, partIds: taken.map((part) => part.id) })), close); }}>
      <BigNumber label={done ? "How many did you assemble?" : "How many are you assembling?"} value={qty} max={possible ?? undefined} onChange={setQty} />
      <div className="space-y-2"><h3 className="text-sm font-medium">{done ? "Parts used" : "Tick the parts going into assembly now"}</h3><PartList parts={product.parts} pieces={Math.max(1, count)} pick={done ? undefined : { left, toggle }} />{waits && <p className="text-sm text-muted-foreground">You can start now. Add the other parts when they are ready, or they are taken from stock when you press Finished.</p>}</div>
      <MoreDetails value={extra} onChange={setExtra} today={today} workers={workers} />
      <SaveButton pending={pending} disabled={count < 1 || (possible != null && count > possible)}>{done ? `Save ${count || ""} assembled` : `Start ${count || ""}`}</SaveButton>
    </form>
  );
}

export function DamagedPartDialog({ parts, today }: { parts: BuildPart[]; today: string }) {
  return (
    <ActionDialog title="Damaged part" description="A bought part that broke or is unusable. For castings, open the card on the Board and press “Bad pieces”." trigger={<Button variant="outline"><ThumbsDown />Damaged part</Button>}>
      {(close) => <DamagedPartForm parts={parts} today={today} close={close} />}
    </ActionDialog>
  );
}
function DamagedPartForm({ parts, today, close }: { parts: BuildPart[]; today: string; close: () => void }) {
  const { pending, run } = useShopAction();
  const { query, setQuery, found } = useSearch(parts, (row) => row.name);
  const [id, setId] = React.useState<string | null>(null);
  const [qty, setQty] = React.useState("");
  const part = parts.find((row) => row.id === id);
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); if (id) run(() => rejectPartAction({ date: today, rawMaterialId: id, qty: Number(qty), reason: "Damaged in assembly" }), close); }}>
      {parts.length > 8 && <SearchBox label="Search parts" value={query} onChange={setQuery} />}
      <Choice label="Which part?" value={id} onChange={setId} options={found.slice(0, 20).map((row) => ({ value: row.id, label: row.name, sub: `${fmt(row.inStock)} ${row.unit} in stock` }))} />
      <BigNumber label="How many?" value={qty} max={part ? Math.max(0, Math.floor(part.inStock)) : undefined} onChange={setQty} />
      <SaveButton pending={pending} disabled={!part || Number(qty || 0) <= 0 || Number(qty) > part.inStock}>Save</SaveButton>
    </form>
  );
}
