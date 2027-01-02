"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { countManyAction } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import { fmt } from "@/lib/shopfloor/format";
import { COUNT_MANY_MAX, PLACE_LABEL, type Place } from "@/lib/shopfloor/rules";
import { Empty, Panel } from "./Layout";
import { Choice, ItemPicture, SearchBox, useSearch, useShopAction } from "./ui";

export type CountRow = { id: string; name: string; photoUrl: string | null; search: string; usedIn: string[]; here: Partial<Record<Place, number>>; inSections: number };
const PLACES: { value: Place; label: string; sub: string }[] = [
  { value: "NEW", label: PLACE_LABEL.NEW, sub: "No work done yet" }, { value: "DRILLED_PAINTED", label: "Drilled and painted", sub: "Only machining left" }, { value: "STOCK", label: PLACE_LABEL.STOCK, sub: "All work done. Workers do not see these" },
];

/** One box for every casting, so a whole shelf is counted in one go. Empty boxes are left alone. */
export function CountSheet({ castings, today }: { castings: CountRow[]; today: string }) {
  const router = useRouter();
  const { pending, run } = useShopAction();
  const [place, setPlace] = React.useState<Place>("NEW");
  const [values, setValues] = React.useState<Record<string, string>>({});
  const { query, setQuery, found } = useSearch(castings, (row) => row.search);
  const typed = Object.entries(values).filter(([, value]) => value !== "").map(([castingMasterId, value]) => ({ castingMasterId, counted: Number(value) }));
  const tooMany = typed.length > COUNT_MANY_MAX;
  // Enter goes to the next casting, so the keyboard never has to close.
  const next = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const boxes = [...document.querySelectorAll<HTMLInputElement>("input[data-count]")];
    boxes[boxes.indexOf(event.currentTarget) + 1]?.focus();
  };
  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (typed.length && !tooMany) run(() => countManyAction({ date: today, place, rows: typed }), () => { setValues({}); router.refresh(); }); }}>
      <div className="max-w-3xl"><Choice columns="sm:grid-cols-3" label="What is done on these pieces?" value={place} onChange={(value) => { if (!typed.length || window.confirm("The numbers you typed are not saved yet. Clear them?")) { setPlace(value); setValues({}); } }} options={PLACES} /></div>
      <div className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-3 bg-background/95 px-1 py-3 backdrop-blur">
        <div className="min-w-0 flex-1 basis-56"><SearchBox label="Search casting or product" value={query} onChange={setQuery} /></div>
        <Button type="submit" className="h-11" disabled={pending || !typed.length || tooMany}>{pending ? "Saving…" : typed.length ? `Save ${typed.length} ${typed.length === 1 ? "count" : "counts"}` : "Save counts"}</Button>
        {tooMany && <p className="w-full text-sm text-[#ffa6ad]">Save up to {COUNT_MANY_MAX} at a time.</p>}
      </div>
      <Panel>{found.length ? <ul className="divide-y">{found.map((row) => (
        <li key={row.id} className="flex items-center gap-4 px-5 py-3">
          <ItemPicture name={row.name} photoUrl={row.photoUrl} />
          <label htmlFor={`count-${row.id}`} className="min-w-0 flex-1"><span className="block font-medium break-words">{row.name}</span><span className="block truncate text-xs text-muted-foreground">Book says {fmt(row.here[place] ?? 0)}{row.inSections > 0 && <span className="text-[#ffd09b]">, {fmt(row.inSections)} more in sections</span>}{row.usedIn.length > 0 && ` · ${row.usedIn.join(", ")}`}</span></label>
          <Input id={`count-${row.id}`} data-count inputMode="numeric" enterKeyHint="next" autoComplete="off" placeholder="–" value={values[row.id] ?? ""} onKeyDown={next} onChange={(event) => setValues((now) => ({ ...now, [row.id]: event.target.value.replace(/\D/g, "").slice(0, 6) }))} className="h-12 w-24 shrink-0 text-center text-lg font-semibold tabular-nums md:text-lg" />
        </li>
      ))}</ul> : <Empty>{query ? `Nothing found for “${query}”.` : "Add your castings first."}</Empty>}</Panel>
    </form>
  );
}
