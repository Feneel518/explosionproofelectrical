"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { dayOf, dayWords, monthWords, type WorkerHistory } from "@/lib/shopfloor/history";
import { cn } from "@/lib/utils";
import { Both, Name, Nothing, Picture, PRESS } from "./parts";

/** All the worker's own work, a month at a time, newest day first. Loaded only when opened, to spare the phone's data. */
export function History({ version }: { version: string }) {
  const [month, setMonth] = React.useState("");
  const [data, setData] = React.useState<WorkerHistory | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [again, setAgain] = React.useState(0);

  // `version` changes when anyone saves something, for example when the office takes an entry back.
  React.useEffect(() => {
    const stop = new AbortController();
    (async () => {
      try {
        const reply = await fetch(`/work/history?month=${month}`, { cache: "no-store", signal: stop.signal });
        if (!reply.ok) throw new Error();
        const next = await reply.json();
        setData(next);
        setFailed(false);
      } catch { if (!stop.signal.aborted) setFailed(true); }
    })();
    return () => stop.abort();
  }, [month, version, again]);

  const retry = { words: ["फिर से देखो", "Try again"] as [string, string], go: () => { setFailed(false); setAgain((count) => count + 1); } };
  const waiting = !data || (month !== "" && data.month !== month);
  if (waiting && failed) return <Nothing words={["इंटरनेट नहीं है", "No internet"]} action={retry} />;
  if (!data) return <Nothing words={["रुको…", "Loading…"]} />;

  const go = (to: string) => { setFailed(false); setMonth(to); window.scrollTo(0, 0); };
  const arrow = cn(PRESS, "grid size-16 shrink-0 place-items-center rounded-2xl bg-white/15 disabled:opacity-25");
  const today = dayOf(new Date()), { before, after } = data;
  return (
    <>
      <div className="flex items-center gap-2 rounded-2xl bg-[#111827] p-3 text-white">
        <button type="button" aria-label="पिछला महीना / Earlier month" disabled={!before || waiting} onClick={() => before && go(before)} className={arrow}><ChevronLeft className="size-9" aria-hidden="true" /></button>
        <div className="min-w-0 flex-1 text-center" aria-live="polite">
          <h2><Both words={monthWords(data.month)} className="text-xl font-bold" small="text-sm" /></h2>
          <p className="mt-1"><span className="text-4xl leading-tight font-bold tabular-nums">{data.total}</span> <span className="text-sm font-medium"><span lang="hi">पीस</span> / pcs</span></p>
          {data.bad > 0 && <p className="text-base font-bold text-[#fecaca]"><span lang="hi">खराब</span> / Rejected: <span className="tabular-nums">{data.bad}</span></p>}
        </div>
        <button type="button" aria-label="अगला महीना / Later month" disabled={!after || waiting} onClick={() => after && go(after)} className={arrow}><ChevronRight className="size-9" aria-hidden="true" /></button>
      </div>
      <div aria-busy={waiting} className={cn("space-y-3", waiting && "opacity-50")}>
        {!data.days.length && <Nothing words={["इस महीने कुछ नहीं किया", "Nothing done this month"]} action={before ? { words: ["पुराना काम देखो", "See earlier work"], go: () => go(before) } : undefined} />}
        {data.days.map((day) => {
          const [hindi, english] = dayWords(day.date);
          return (
            <section key={day.date} aria-label={english} className="overflow-hidden rounded-2xl border border-black/10 bg-white">
              <div className="flex items-center justify-between gap-3 bg-[#dcfce7] px-4 py-3 text-[#14532d]">
                <h3><Both words={day.date === today ? [`आज, ${hindi}`, `Today, ${english}`] : [hindi, english]} className="text-xl font-bold" small="text-sm" /></h3>
                <p className="shrink-0 text-right text-3xl leading-none font-bold tabular-nums">{day.total}{day.bad > 0 && <span className="mt-1 block text-sm text-[#991b1b]"><span lang="hi">खराब</span> / Reject {day.bad}</span>}</p>
              </div>
              <ul className="divide-y divide-black/10">{day.items.map((item) => (
                <li key={`${item.section}:${item.key}:${item.bad}`} className="flex items-center gap-3 p-3">
                  <Picture name={item.name} photoUrl={item.photoUrl} className="size-24 text-2xl" />
                  <span className="min-w-0 flex-1"><Name of={item} className="text-lg font-semibold" />{item.bad && <span className="mt-1 inline-block rounded-lg bg-[#fee2e2] px-2 py-0.5 text-sm font-bold text-[#991b1b]"><span lang="hi">खराब</span> / Reject</span>}</span>
                  <span className={cn("shrink-0 text-3xl font-bold tabular-nums", item.bad && "text-[#b91c1c]")}>{item.qty}</span>
                </li>
              ))}</ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
