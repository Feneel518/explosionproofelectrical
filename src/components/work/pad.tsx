"use client";

import * as React from "react";
import { ArrowLeft, Delete } from "lucide-react";

import { cn } from "@/lib/utils";
import { Both, Name, Photo, PRESS } from "./parts";

export function BackButton({ back, disabled }: { back: () => void; disabled?: boolean }) {
  return <button type="button" onClick={back} disabled={disabled} className={cn(PRESS, "flex min-h-13 items-center gap-2 rounded-xl border border-black/10 bg-white px-3 pr-4")}><ArrowLeft className="size-6" aria-hidden="true" /><Both words={["वापस", "Back"]} className="text-left text-base font-bold" small="text-xs" /></button>;
}

/** Back, the name, and the large photo. */
export function ItemTop({ of, back, disabled, children }: { of: { name: string; hindi: string; photoUrl: string | null }; back: () => void; disabled?: boolean; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1 space-y-2"><BackButton back={back} disabled={disabled} /><h1><Name of={of} className="text-lg font-bold" /></h1>{children}</div>
      <Photo of={of} />
    </div>
  );
}

/** The typed number. `max` is how many there are; null when that is not known right now. */
export function NumberBox({ typed, max }: { typed: string; max: number | null }) {
  const over = max != null && (Number(typed || 0) > max || !max);
  return (
    <div aria-live="polite" className={cn("flex min-h-22 min-w-0 flex-1 flex-col items-center justify-center rounded-2xl border-2 bg-white", over ? "border-[#b91c1c] text-[#b91c1c]" : "border-[#111827]")}>
      {max === 0 ? null : typed ? <span className="text-5xl leading-none font-bold tabular-nums">{typed}</span> : <Both words={["कितने पीस?", "How many?"]} className="text-center text-xl font-bold text-[#4b5563]" small="text-sm" />}
      {over && (max ? <span className="mt-1 text-base font-bold"><span lang="hi">सिर्फ {max} हैं</span> / Only {max}</span> : <Both words={["अब नहीं बचे", "None left now"]} className="text-center text-xl font-bold" small="text-sm" />)}
    </div>
  );
}

export function NumberPad({ typed, setTyped, disabled }: { typed: string; setTyped: React.Dispatch<React.SetStateAction<string>>; disabled?: boolean }) {
  const key = "min-h-13 flex-1 [@media(max-height:639px)]:min-h-11 rounded-xl border border-black/10 bg-white text-2xl font-bold tabular-nums shadow-sm disabled:opacity-40";
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {[["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "x"]].map((row) => (
        <div key={row.join()} className="flex min-h-0 flex-1 gap-2">{row.map((digit) => digit === "" ? <span key="none" className="flex-1" /> : digit === "x"
          ? <button key={digit} type="button" aria-label="मिटाओ / Delete" disabled={disabled || !typed} onClick={() => setTyped((now) => now.slice(0, -1))} className={cn(PRESS, key, "grid place-items-center")}><Delete className="size-7" aria-hidden="true" /></button>
          : <button key={digit} type="button" disabled={disabled} onClick={() => setTyped((now) => (now + digit).replace(/^0+/, "").slice(0, 5))} className={cn(PRESS, key)}>{digit}</button>)}</div>
      ))}
    </div>
  );
}
