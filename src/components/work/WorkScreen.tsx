"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarDays, Check, ClipboardList, Delete, Hammer, Package, Search, Undo2 } from "lucide-react";

import { reportDoneAction, sendOnAction, takeBackAction } from "@/lib/actions/work/workActions";
import type { ShopResult } from "@/lib/shopfloor/ledger";
import type { Section, Step } from "@/lib/shopfloor/rules";
import type { DoneToday, Short, WorkItem } from "@/lib/shopfloor/workerWork";
import { cn } from "@/lib/utils";
import { History } from "./History";
import { useLive } from "./LiveRefresh";
import { Both, Name, Nothing, Photo, Picture, PRESS, Problem } from "./parts";
import { SECTION_WORDS, type Words } from "./words";

const NO_LINE = "इंटरनेट नहीं है। फिर से दबाओ। / No internet. Press again.";
function useSave() {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [problem, setProblem] = React.useState<string | null>(null);
  /** The line broke, so it may or may not have been saved. */
  const [unsure, setUnsure] = React.useState(false);
  const send = (work: () => Promise<ShopResult>, done: (result: ShopResult & { ok: true }) => void) => start(async () => {
    setProblem(null);
    try {
      const result = await work();
      setUnsure(false);
      if (result.ok) done(result); else setProblem(result.message);
      router.refresh();
    } catch { setProblem(NO_LINE); setUnsure(true); }
  });
  return { pending, problem, unsure, send };
}

type Tab = "mine" | "more" | "today" | "history";

export function WorkScreen({ version, name, section, items, today }: { version: string; name: string; section: Section; items: WorkItem[]; today: DoneToday[] }) {
  useLive(version);
  const params = useSearchParams();
  const tab = (["mine", "more", "today", "history"] as Tab[]).find((row) => row === params.get("tab")) ?? "mine";
  const open = params.get("item");
  // The list changes after a save, so the open item is kept until the worker is finished with it.
  const [kept, setKept] = React.useState<WorkItem | null>(null);
  const item = open ? items.find((row) => row.key === open) ?? (kept?.key === open ? kept : null) : null;
  const total = today.reduce((sum, row) => sum + row.qty, 0);

  // In the address, so the phone's back button closes the number pad instead of leaving.
  const show = (next: Tab) => { window.history.replaceState(null, "", `/work?tab=${next}`); window.scrollTo(0, 0); };
  const pick = (row: WorkItem) => { setKept(row); window.history.pushState(null, "", `/work?tab=${tab}&item=${encodeURIComponent(row.key)}`); window.scrollTo(0, 0); };

  if (item) return <Report key={item.key} item={item} gone={!items.includes(item)} today={today} section={section} close={() => show(tab)} />;
  const mine = items.filter((row) => row.mine);
  const tabs: { id: Tab; words: Words; icon: typeof Hammer; count?: number }[] = [
    { id: "mine", words: ["मेरा काम", "My work"], icon: Hammer, count: mine.length },
    { id: "more", words: ["और माल", "More items"], icon: Package },
    { id: "today", words: ["आज किया", "Done today"], icon: ClipboardList },
    { id: "history", words: ["हिसाब", "History"], icon: CalendarDays },
  ];
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-black/10 bg-white px-4 py-3">
        <h1><Both words={SECTION_WORDS[section]} className="text-2xl font-bold" small="text-sm" /></h1>
        <p className="min-w-0 text-right text-base font-semibold break-words">{name}</p>
      </header>
      <main className="flex-1 space-y-3 p-3 pb-28">
        {tab === "mine" && (mine.length ? mine.map((row) => <ItemButton key={row.key} item={row} pick={pick} />) : <Nothing words={["अभी कोई काम नहीं भेजा", "No work sent to you yet"]} action={{ words: ["और माल देखो", "See more items"], go: () => show("more") }} />)}
        {tab === "more" && <More items={items.filter((row) => !row.mine)} pick={pick} />}
        {tab === "today" && <Today rows={today} total={total} />}
        {tab === "history" && <History version={version} />}
      </main>
      <nav aria-label="Work" className="fixed inset-x-0 bottom-0 z-10 border-t border-black/10 bg-white pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto grid max-w-xl grid-cols-4">{tabs.map(({ id, words, icon: Icon, count }) => (
          <li key={id}>
            <button type="button" aria-current={tab === id ? "page" : undefined} onClick={() => show(id)}
              className={cn(PRESS, "relative flex min-h-18 w-full flex-col items-center justify-center gap-0.5 border-t-4 px-1 py-1.5 text-center", tab === id ? "border-[#15803d] font-bold text-[#15803d]" : "border-transparent font-semibold text-[#4b5563]")}>
              <span className="relative"><Icon className="size-6" aria-hidden="true" />{Boolean(count) && <span className="absolute -top-1.5 left-4 min-w-5 rounded-full bg-[#b91c1c] px-1.5 text-xs leading-5 font-bold text-white">{count}</span>}</span>
              <Both words={words} className="text-base" small="text-xs" />
            </button>
          </li>
        ))}</ul>
      </nav>
    </div>
  );
}

function ItemButton({ item, pick }: { item: WorkItem; pick: (item: WorkItem) => void }) {
  return (
    <button type="button" onClick={() => pick(item)} className={cn(PRESS, "block w-full space-y-3 rounded-2xl border border-black/10 bg-white p-3 text-left shadow-sm")}>
      <span className="flex items-center gap-3">
        <Picture name={item.name} photoUrl={item.photoUrl} />
        <span className="min-w-0 flex-1 space-y-2">
          <Name of={item} className="text-xl font-semibold" />
          {item.qty != null && <span className="flex items-baseline gap-2"><span className="text-4xl leading-none font-bold tabular-nums">{item.qty}</span><span className="text-base font-medium text-[#4b5563]"><span lang="hi">पीस</span> / pcs</span></span>}
        </span>
      </span>
      <PartsShort parts={item.missing} />
    </button>
  );
}

function PartsShort({ parts }: { parts: Short[] }) {
  if (!parts.length) return null;
  return (
    <span className="block space-y-1.5 text-sm font-semibold text-[#b91c1c]">
      <span className="block"><span lang="hi">सामान कम है</span> / Parts short:</span>
      {parts.map((part) => <span key={part.id} className="flex items-center gap-2"><Picture name={part.name} photoUrl={part.photoUrl} small />{part.name}</span>)}
    </span>
  );
}

function More({ items, pick }: { items: WorkItem[]; pick: (item: WorkItem) => void }) {
  const [query, setQuery] = React.useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = items.filter((item) => words.every((word) => item.search.toLowerCase().includes(word)));
  if (!items.length) return <Nothing words={["और माल नहीं है", "No more items now"]} />;
  return (
    <>
      <label className="relative block">
        <Search className="absolute top-1/2 left-4 size-6 -translate-y-1/2 text-[#4b5563]" aria-hidden="true" />
        <span className="sr-only">Search</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="नाम से ढूँढो / Search" autoComplete="off"
          className="h-14 w-full rounded-2xl border border-black/20 bg-white pr-4 pl-13 text-lg placeholder:text-[#6b7280] focus-visible:outline-3 focus-visible:outline-[#1d4ed8]" />
      </label>
      {found.length ? found.map((item) => <ItemButton key={item.key} item={item} pick={pick} />) : <Nothing words={["नहीं मिला", "Not found"]} />}
    </>
  );
}

/** One item: type how many on big keys, press Done. */
function Report({ item, gone, today, section, close }: { item: WorkItem; gone: boolean; today: DoneToday[]; section: Section; close: () => void }) {
  const { pending, problem, unsure, send } = useSave();
  const [typed, setTyped] = React.useState("");
  const [id] = React.useState(() => crypto.randomUUID());
  const [saved, setSaved] = React.useState<{ qty: number; next: Next } | null>(null);
  const qty = Number(typed || 0);
  // After a broken line the number may already be counted, so it must be possible to press again. The list tells if it was saved.
  const found = unsure && !pending ? today.find((row) => row.id === id) : undefined;
  const max = pending || unsure ? null : gone ? 0 : item.max;
  const over = max != null && (qty > max || !max);
  const all = item.qty != null && item.max != null && !gone ? Math.min(item.qty, item.max) : null;
  const key = "min-h-13 flex-1 rounded-xl border border-black/10 bg-white text-2xl font-bold tabular-nums shadow-sm disabled:opacity-40";
  const done = saved ?? found;
  if (done) return <Saved id={id} qty={done.qty} next={done.next} item={item} section={section} close={close} />;
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <button type="button" onClick={close} disabled={pending} className={cn(PRESS, "flex min-h-13 items-center gap-2 rounded-xl border border-black/10 bg-white px-3 pr-4")}><ArrowLeft className="size-6" aria-hidden="true" /><Both words={["वापस", "Back"]} className="text-left text-base font-bold" small="text-xs" /></button>
          <h1><Name of={item} className="text-lg font-bold" /></h1>
        </div>
        <Photo of={item} />
      </div>
      <div className="flex items-stretch gap-3">
        <div aria-live="polite" className={cn("flex min-h-22 min-w-0 flex-1 flex-col items-center justify-center rounded-2xl border-2 bg-white", over ? "border-[#b91c1c] text-[#b91c1c]" : "border-[#111827]")}>
          {max === 0 ? null : typed ? <span className="text-5xl leading-none font-bold tabular-nums">{typed}</span> : <Both words={["कितने पीस?", "How many?"]} className="text-center text-xl font-bold text-[#4b5563]" small="text-sm" />}
          {over && (max ? <span className="mt-1 text-base font-bold"><span lang="hi">सिर्फ {max} हैं</span> / Only {max}</span> : <Both words={["अब नहीं बचे", "None left now"]} className="text-center text-xl font-bold" small="text-sm" />)}
        </div>
        {all != null && all > 0 && <button type="button" disabled={pending} onClick={() => setTyped(String(all))} className={cn(PRESS, "min-w-24 rounded-2xl border-2 border-[#111827] bg-white px-3 py-2 text-center")}><span className="block text-2xl font-bold tabular-nums">{all}</span><Both words={["सब", "All"]} className="text-base font-bold" small="text-xs" /></button>}
      </div>
      {item.missing.length > 0 && !problem && <p className="text-sm font-semibold text-[#b91c1c]"><span lang="hi">सामान कम है</span> / Parts short: {item.missing.map((part) => part.name).join(", ")}</p>}
      <Problem text={problem} />
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        {[["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "x"]].map((row) => (
          <div key={row.join()} className="flex min-h-0 flex-1 gap-2">{row.map((digit) => digit === "" ? <span key="none" className="flex-1" /> : digit === "x"
            ? <button key={digit} type="button" aria-label="मिटाओ / Delete" disabled={pending || !typed} onClick={() => setTyped(typed.slice(0, -1))} className={cn(PRESS, key, "grid place-items-center")}><Delete className="size-7" aria-hidden="true" /></button>
            : <button key={digit} type="button" disabled={pending} onClick={() => setTyped((now) => (now + digit).replace(/^0+/, "").slice(0, 5))} className={cn(PRESS, key)}>{digit}</button>)}</div>
        ))}
      </div>
      <button type="button" disabled={pending || !qty || over} onClick={() => send(() => reportDoneAction({ id, key: item.key, qty }), (result) => setSaved({ qty: Number(result.message), next: result.next ?? [] }))}
        className={cn(PRESS, "flex min-h-18 items-center justify-center gap-3 rounded-2xl bg-[#15803d] px-4 py-2 text-white disabled:bg-[#d1d5db] disabled:text-[#4b5563]")}>
        {pending ? <Both words={["रुको…", "Saving…"]} className="text-center text-2xl font-bold" small="text-sm" /> : <><Check className="size-8" strokeWidth={3} aria-hidden="true" /><Both words={[qty ? `${qty} हो गया` : "हो गया", qty ? `${qty} done` : "Done"]} className="text-2xl font-bold" small="text-sm" /></>}
      </button>
    </div>
  );
}

type Next = DoneToday["next"];

/** One big button for each section the pieces can go to, and one to keep them. */
function SendTo({ id, qty, next, pending, send, done }: { id: string; qty: number; next: Next; pending: boolean; send: ReturnType<typeof useSave>["send"]; done: (to: Step) => void }) {
  return next.map((row) => {
    const [hindi, english] = SECTION_WORDS[row.to], some = row.qty < qty;
    return (
      <button key={row.to} type="button" disabled={pending} onClick={() => send(() => sendOnAction(id, row.to), () => done(row.to))}
        className={cn(PRESS, "flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-[#1d4ed8] px-4 py-2 text-white disabled:opacity-60")}>
        <Both words={[`${some ? `${row.qty} ` : ""}${hindi} में भेजो`, `Send ${some ? `${row.qty} ` : ""}to ${english}`]} className="text-xl font-bold" small="text-sm" /><ArrowRight className="size-7 shrink-0" strokeWidth={3} aria-hidden="true" />
      </button>
    );
  });
}

function Saved({ id, qty, next, item, section, close }: { id: string; qty: number; next: Next; item: WorkItem; section: Section; close: () => void }) {
  const { pending, problem, send } = useSave();
  const [sentTo, setSentTo] = React.useState<Step | null>(null);
  const choose = next.length > 0 && !sentTo;
  const [hindi, english] = SECTION_WORDS[section];
  return (
    <div role="status" className="mx-auto flex min-h-dvh max-w-xl flex-col gap-3 bg-[#15803d] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-white">
      <div className={cn("flex flex-1 flex-col items-center justify-center text-center", choose ? "gap-1.5" : "gap-3")}>
        {item.photoUrl && <Picture name={item.name} photoUrl={item.photoUrl} className={choose ? "hidden size-17 [@media(min-height:620px)]:block [@media(min-height:700px)]:size-32" : "size-40"} />}
        <div className="flex items-center gap-3">
          <span className={cn("grid place-items-center rounded-full bg-white text-[#15803d]", choose ? "size-12 [&>svg]:size-8" : "size-16 [&>svg]:size-11")}><Check className="size-16" strokeWidth={3.5} aria-hidden="true" /></span>
          <p className={cn("leading-none font-bold tabular-nums", choose ? "text-5xl" : "text-6xl")}>{qty}</p>
        </div>
        <Both words={[`${hindi} हो गई`, `${english} done`]} className="text-2xl font-bold" small={choose ? "text-base" : "text-lg"} />
        <Name of={item} className="text-lg font-semibold" />
        {sentTo && <p className="rounded-xl bg-white/20 px-4 py-2"><Both words={[`${SECTION_WORDS[sentTo][0]} में भेज दिया`, `Sent to ${SECTION_WORDS[sentTo][1]}`]} className="text-xl font-bold" small="text-sm" /></p>}
        {!next.length && section !== "ASSEMBLY" && <p className="rounded-xl bg-white/20 px-4 py-2"><Both words={["असेंबली के लिए तैयार", "Ready for assembly"]} className="text-xl font-bold" small="text-sm" /></p>}
      </div>
      <div className="space-y-3">
        <Problem text={problem} />
        {choose && <><Both words={["अब कहाँ भेजना है?", "Send them where?"]} className="text-center text-xl font-bold" small="text-sm" /><SendTo {...{ id, qty, next, pending, send }} done={setSentTo} /></>}
        <button type="button" disabled={pending} onClick={close} className={cn(PRESS, "min-h-16 w-full rounded-2xl bg-white py-2 text-[#14532d] disabled:opacity-60")}><Both words={choose ? ["यहीं रखो", "Keep here"] : ["ठीक है", "OK"]} className="text-2xl font-bold" small="text-sm" /></button>
        <button type="button" disabled={pending} onClick={() => send(() => takeBackAction(id), close)} className={cn(PRESS, "flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl border-2 border-white py-2")}><Undo2 className="size-6" aria-hidden="true" /><Both words={["गलत है, वापस लो", "Wrong, undo"]} className="text-lg font-bold" small="text-sm" /></button>
      </div>
    </div>
  );
}

function Today({ rows, total }: { rows: DoneToday[]; total: number }) {
  if (!rows.length) return <Nothing words={["आज अभी कुछ नहीं किया", "Nothing done yet today"]} />;
  return (
    <>
      <div className="flex items-center justify-between rounded-2xl bg-[#111827] p-4 text-white"><Both words={["आज कुल", "Total today"]} className="text-xl font-bold" small="text-sm" /><span className="text-4xl font-bold tabular-nums">{total}</span></div>
      <ul className="space-y-3">{rows.map((row) => <DoneRow key={row.id} row={row} />)}</ul>
    </>
  );
}

function DoneRow({ row }: { row: DoneToday }) {
  const { pending, problem, send } = useSave();
  const [sure, setSure] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const next = row.next.filter(({ to }) => to !== row.sentTo);
  return (
    <li className="space-y-3 rounded-2xl border border-black/10 bg-white p-3">
      <div className="flex items-center gap-3">
        <Picture name={row.name} photoUrl={row.photoUrl} className="size-28" />
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block text-4xl leading-none font-bold tabular-nums">{row.qty}</span>
          <Name of={row} className="text-lg font-semibold" /><span className="block text-sm font-medium text-[#4b5563]">{row.time}</span>
          {row.sentTo && <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#dbeafe] px-2 py-1 text-sm font-bold text-[#1e40af]"><ArrowRight className="size-4" strokeWidth={3} aria-hidden="true" /><span><span lang="hi">{SECTION_WORDS[row.sentTo][0]}</span> / {SECTION_WORDS[row.sentTo][1]}</span></span>}
        </span>
      </div>
      {!sure && !sending && <div className="flex gap-2">
        <button type="button" onClick={() => setSure(true)} className={cn(PRESS, "min-h-14 flex-1 rounded-xl border border-black/20 px-3 text-center")}><Both words={["वापस लो", "Undo"]} className="text-lg font-bold" small="text-xs" /></button>
        {next.length > 0 && !row.sentTo && <button type="button" onClick={() => setSending(true)} className={cn(PRESS, "flex min-h-14 flex-1 items-center justify-center gap-3 rounded-xl bg-[#1d4ed8] text-white")}><Both words={["आगे भेजो", "Send on"]} className="text-lg font-bold" small="text-xs" /><ArrowRight className="size-6" strokeWidth={3} aria-hidden="true" /></button>}
      </div>}
      {sure && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={pending} onClick={() => send(() => takeBackAction(row.id), () => setSure(false))} className={cn(PRESS, "min-h-14 rounded-xl bg-[#b91c1c] text-white disabled:opacity-60")}><Both words={pending ? ["रुको…", "Wait…"] : ["हाँ, वापस लो", "Yes, undo"]} className="text-lg font-bold" small="text-xs" /></button>
          <button type="button" disabled={pending} onClick={() => setSure(false)} className={cn(PRESS, "min-h-14 rounded-xl border border-black/20")}><Both words={["नहीं", "No"]} className="text-lg font-bold" small="text-xs" /></button>
        </div>
      )}
      {sending && <div className="space-y-2">
        <SendTo {...{ id: row.id, qty: row.qty, next, pending, send }} done={() => setSending(false)} />
        <button type="button" disabled={pending} onClick={() => setSending(false)} className={cn(PRESS, "min-h-14 w-full rounded-xl border border-black/20")}><Both words={["यहीं रखो", "Keep here"]} className="text-lg font-bold" small="text-xs" /></button>
      </div>}
      <Problem text={problem} />
    </li>
  );
}
