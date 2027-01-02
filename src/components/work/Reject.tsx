"use client";

import * as React from "react";
import { ThumbsDown, Undo2 } from "lucide-react";

import { reportBadAction, takeBackAction } from "@/lib/actions/work/workActions";
import { REJECT_REASONS, type RejectReason, type Section } from "@/lib/shopfloor/rules";
import type { DoneToday, ProductPart, WorkItem } from "@/lib/shopfloor/workerWork";
import { cn } from "@/lib/utils";
import { BackButton, ItemTop, NumberBox, NumberPad } from "./pad";
import { Both, Name, Nothing, Picture, PRESS, Problem } from "./parts";
import { useSave } from "./useSave";
import { REASON_WORDS } from "./words";

const PAGE = "mx-auto flex min-h-dvh max-w-xl flex-col gap-2.5 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]";

/** Bad pieces: how many, then what is wrong. An assembly worker first says which part is bad. */
export function Reject({ id, item, section, start, today, back, close }: { id: string; item: WorkItem; section: Section; start: string; today: DoneToday[]; back: () => void; close: () => void }) {
  const assembly = section === "ASSEMBLY";
  const { pending, problem, unsure, send } = useSave();
  const [part, setPart] = React.useState<ProductPart | null>(null);
  const [typed, setTyped] = React.useState(assembly ? "" : start);
  const [counted, setCounted] = React.useState(!assembly);
  const [saved, setSaved] = React.useState<number | null>(null);
  // After a broken line it may be saved all the same. The list tells.
  const done = saved ?? (unsure && !pending ? today.find((row) => row.id === id)?.qty : undefined);
  const qty = Number(typed || 0), about = part ?? item;

  if (done) return <Rejected id={id} qty={done} of={about} close={close} />;
  if (assembly && !part) return <ChoosePart item={item} back={back} choose={setPart} />;
  if (!counted) {
    const max = part!.max;
    return (
      <div className={PAGE}>
        <ItemTop of={part!} back={() => { setPart(null); setTyped(""); }} />
        <div className="flex"><NumberBox typed={typed} max={max} /></div>
        <NumberPad typed={typed} setTyped={setTyped} />
        <button type="button" disabled={!qty || qty > max} onClick={() => { setCounted(true); window.scrollTo(0, 0); }} className={cn(PRESS, "flex min-h-18 items-center justify-center gap-3 rounded-2xl bg-[#b91c1c] px-4 py-2 text-white disabled:bg-[#d1d5db] disabled:text-[#4b5563]")}>
          <ThumbsDown className="size-7" aria-hidden="true" /><Both words={[qty ? `${qty} खराब` : "खराब", qty ? `${qty} rejected` : "Reject"]} className="text-2xl font-bold" small="text-sm" />
        </button>
      </div>
    );
  }
  const report = (reason: RejectReason) => send(() => reportBadAction({ id, key: item.key, part: part?.key, qty, reason }), (result) => setSaved(Number(result.message)));
  return (
    <div className={PAGE}>
      <ItemTop of={about} back={assembly ? () => setCounted(false) : back} disabled={pending} />
      <p className="flex items-center justify-center gap-3 rounded-2xl bg-[#fee2e2] p-3 text-[#991b1b]"><span className="text-5xl leading-none font-bold tabular-nums">{qty}</span><Both words={["खराब", "Rejected"]} className="text-2xl font-bold" small="text-sm" /></p>
      <h2><Both words={pending ? ["रुको…", "Saving…"] : ["क्या खराबी है?", "What is wrong?"]} className="text-center text-xl font-bold" small="text-sm" /></h2>
      <Problem text={problem} />
      <div className="grid grid-cols-2 gap-2.5">{REJECT_REASONS.map((reason) => (
        <button key={reason} type="button" disabled={pending} onClick={() => report(reason)} className={cn(PRESS, "min-h-18 rounded-2xl border-2 border-[#b91c1c] bg-white px-2 py-1.5 text-[#991b1b] last:odd:col-span-2 disabled:opacity-50")}><Both words={REASON_WORDS[reason]} className="text-xl font-bold" small="text-sm" /></button>
      ))}</div>
    </div>
  );
}

function ChoosePart({ item, back, choose }: { item: WorkItem; back: () => void; choose: (part: ProductPart) => void }) {
  const [parts, setParts] = React.useState<ProductPart[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [again, setAgain] = React.useState(0);
  const product = item.key.split(":")[1];
  React.useEffect(() => {
    const stop = new AbortController();
    fetch(`/work/parts?product=${encodeURIComponent(product)}`, { cache: "no-store", signal: stop.signal })
      .then((reply) => { if (!reply.ok) throw new Error(); return reply.json(); }).then(setParts).catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  }, [product, again]);
  return (
    <div className={PAGE}>
      <div className="flex items-center gap-3"><BackButton back={back} /><h1 className="flex-1"><Both words={["कौन सा पार्ट खराब है?", "Which part is bad?"]} className="text-xl font-bold" small="text-sm" /></h1></div>
      {failed ? <Nothing words={["इंटरनेट नहीं है", "No internet"]} action={{ words: ["फिर से देखो", "Try again"], go: () => { setFailed(false); setAgain((count) => count + 1); } }} />
        : !parts ? <Nothing words={["रुको…", "Loading…"]} /> : !parts.length ? <Nothing words={["ऑफिस को बताओ", "Tell the office"]} />
        : parts.map((part) => (
          <button key={part.key} type="button" disabled={!part.max} onClick={() => { choose(part); window.scrollTo(0, 0); }} className={cn(PRESS, "flex w-full items-center gap-3 rounded-2xl border border-black/10 bg-white p-3 text-left shadow-sm disabled:opacity-60")}>
            <Picture name={part.name} photoUrl={part.photoUrl} className="size-28" />
            <span className="min-w-0 flex-1 space-y-1"><Name of={part} className="text-xl font-semibold" />{!part.max && <span className="block text-sm font-semibold text-[#b91c1c]"><span lang="hi">स्टॉक में नहीं है, ऑफिस को बताओ</span> / None in stock, tell the office</span>}</span>
          </button>
        ))}
    </div>
  );
}

function Rejected({ id, qty, of, close }: { id: string; qty: number; of: { name: string; hindi: string; photoUrl: string | null }; close: () => void }) {
  const { pending, problem, send } = useSave();
  return (
    <div role="status" className="mx-auto flex min-h-dvh max-w-xl flex-col gap-3 bg-[#991b1b] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-white">
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        {of.photoUrl && <Picture name={of.name} photoUrl={of.photoUrl} className="hidden size-24 [@media(min-height:620px)]:block [@media(min-height:700px)]:size-40" />}
        <div className="flex items-center gap-3"><ThumbsDown className="size-12" aria-hidden="true" /><p className="text-6xl leading-none font-bold tabular-nums">{qty}</p></div>
        <Both words={["खराब लिख दिया", "Saved as rejected"]} className="text-2xl font-bold" small="text-lg" />
        <Name of={of} className="text-lg font-semibold" />
        <p className="rounded-xl bg-white/20 px-4 py-2"><Both words={["ये पीस अलग रखो", "Keep these pieces aside"]} className="text-xl font-bold" small="text-sm" /></p>
      </div>
      <Problem text={problem} />
      <button type="button" disabled={pending} onClick={close} className={cn(PRESS, "min-h-16 w-full rounded-2xl bg-white py-2 text-[#7f1d1d] disabled:opacity-60")}><Both words={["ठीक है", "OK"]} className="text-2xl font-bold" small="text-sm" /></button>
      <button type="button" disabled={pending} onClick={() => send(() => takeBackAction(id), close)} className={cn(PRESS, "flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl border-2 border-white py-2")}><Undo2 className="size-6" aria-hidden="true" /><Both words={["गलत है, वापस लो", "Wrong, undo"]} className="text-lg font-bold" small="text-sm" /></button>
    </div>
  );
}
