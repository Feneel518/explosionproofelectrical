"use client";

import * as React from "react";
import Link from "next/link";
import { ThumbsDown, Wrench } from "lucide-react";

import { Button } from "@/components/ui/button";
import { assembleAction, rejectPartAction } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import { fmt } from "@/lib/shopfloor/format";
import type { BuildPart, Buildable } from "@/lib/shopfloor/queries";
import { canMake } from "@/lib/shopfloor/rules";
import { Empty, Panel, Row, Rows } from "./Layout";
import { ActionDialog, BigNumber, Choice, emptyExtra, ItemPicture, MoreDetails, SaveButton, SearchBox, useSearch, useShopAction } from "./ui";

export function AssemblyBoard({ products, workers, today, canWrite }: { products: Buildable[]; workers: string[]; today: string; canWrite: boolean }) {
  const { query, setQuery, found } = useSearch(products, (row) => `${row.title} ${row.parts.map((part) => part.name).join(" ")}`);
  return (
    <div className="space-y-4">
      {products.length > 3 && <div className="sm:w-80"><SearchBox label="Search a product or part" value={query} onChange={setQuery} /></div>}
      <Panel>
        {found.length ? <Rows>{found.slice(0, 60).map((product) => {
          const possible = canMake(product.parts);
          const toMake = Math.max(0, product.ordered - product.finished);
          const pieces = Math.max(1, toMake);
          const short = product.parts.filter((part) => part.counted && part.inStock < part.perUnit * pieces).length;
          return (
            <Row key={product.variantId} picture={<ItemPicture name={product.title} photoUrl={product.photoUrl} />} title={product.title}
              note={`${fmt(product.finished)} ready${toMake ? `, ${fmt(toMake)} more needed for orders` : ""}`} figure={possible == null ? "–" : fmt(possible)} figureNote={possible == null ? "parts not counted" : "can be made now"}
              actions={canWrite && <ActionDialog wide title={`Assemble ${product.title}`} trigger={<Button variant="outline" className="h-11 flex-1 px-4 sm:flex-none" disabled={possible === 0}><Wrench />Assemble</Button>}>{(close) => <AssembleForm {...{ product, possible, workers, today, close }} />}</ActionDialog>}>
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

/** What is in stock against what is needed. Only a shortage is coloured. */
function PartList({ parts, pieces }: { parts: BuildPart[]; pieces: number }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-muted-foreground"><tr><th className="pb-2 font-normal">Part</th><th className="pb-2 text-right font-normal">Needed for {fmt(pieces)}</th><th className="pb-2 pl-4 text-right font-normal">In stock</th></tr></thead>
      <tbody>{parts.map((part) => {
        const need = part.perUnit * pieces;
        const short = part.counted ? Math.max(0, need - part.inStock) : 0;
        return <tr key={part.key} className="border-t"><td className="py-2.5 break-words">{part.name}{short > 0 && <span className="text-[#ffd09b] block text-xs">{fmt(short)} short{part.coming > 0 && `, ${fmt(part.coming)} still in sections`}</span>}</td><td className="py-2.5 text-right align-top tabular-nums">{fmt(need)}</td><td className={`py-2.5 pl-4 text-right align-top tabular-nums ${short ? "text-[#ffd09b]" : ""}`}>{part.counted ? fmt(part.inStock) : "Not counted"}</td></tr>;
      })}</tbody>
    </table>
  );
}

function AssembleForm({ product, possible, workers, today, close }: { product: Buildable; possible: number | null; workers: string[]; today: string; close: () => void }) {
  const { pending, run } = useShopAction();
  const [qty, setQty] = React.useState("");
  const [extra, setExtra] = React.useState(() => emptyExtra(today));
  const count = Number(qty || 0);
  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); run(() => assembleAction({ ...extra, variantId: product.variantId, qty: count }), close); }}>
      <BigNumber label="How many did you assemble?" value={qty} max={possible ?? undefined} onChange={setQty} />
      <div className="space-y-2"><h3 className="text-sm font-medium">Parts used</h3><PartList parts={product.parts} pieces={Math.max(1, count)} /></div>
      <MoreDetails value={extra} onChange={setExtra} today={today} workers={workers} />
      <SaveButton pending={pending} disabled={count < 1 || (possible != null && count > possible)}>Save {count || ""} assembled</SaveButton>
    </form>
  );
}

export function DamagedPartDialog({ parts, today }: { parts: BuildPart[]; today: string }) {
  return (
    <ActionDialog title="Damaged part" description="A bought part that broke or is unusable. For castings, use “Bad pieces” on the Sections page." trigger={<Button variant="outline"><ThumbsDown />Damaged part</Button>}>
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
