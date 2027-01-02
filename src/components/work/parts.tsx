"use client";

import * as React from "react";
import { CircleAlert, X, ZoomIn } from "lucide-react";

import { cn } from "@/lib/utils";
import { ItemImage } from "./ItemImage";
import type { Words } from "./words";

export const PRESS = "touch-manipulation select-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#1d4ed8] active:scale-[0.98] motion-reduce:active:scale-100";

/** Hindi large, English under it. */
export function Both({ words: [hindi, english], className, small }: { words: Words; className?: string; small?: string }) {
  return <span className={cn("block", className)}><span lang="hi" className="block leading-snug">{hindi}</span><span className={cn("block leading-tight font-medium opacity-80", small ?? "text-[0.7em]")}>{english}</span></span>;
}

/** The casting's or product's name: Hindi first, then English if it is written differently. */
export function Name({ of, className, small = "text-sm" }: { of: { name: string; hindi: string }; className?: string; small?: string }) {
  return <span className={cn("block break-words", className)}><span lang="hi" className="block leading-snug">{of.hindi}</span>{of.hindi !== of.name && <span className={cn("block leading-tight font-medium opacity-75", small)}>{of.name}</span>}</span>;
}

/** Large, because workers know a casting by its look. The first letters stand in until there is a photo. */
export function Picture({ name, photoUrl, className, small }: { name: string; photoUrl: string | null; className?: string; small?: boolean }) {
  const box = cn("shrink-0 rounded-xl border border-black/10 bg-white object-contain", small ? "size-14" : "size-36", className);
  if (photoUrl) return <ItemImage src={photoUrl} width={small ? 64 : 256} className={box} />;
  return <span aria-hidden="true" className={cn(box, "grid place-items-center bg-[#e5e7eb] font-bold text-[#4b5563] uppercase", small ? "text-base" : "text-3xl")}>{name.split(/\s+/).slice(0, 2).map((word) => word[0]).join("")}</span>;
}

/** The photo of the open item. A tap fills the screen with it. */
export function Photo({ of }: { of: { name: string; hindi: string; photoUrl: string | null } }) {
  const box = React.useRef<HTMLDialogElement>(null);
  const [open, setOpen] = React.useState(false);
  const size = "size-28 [@media(min-height:640px)]:size-36";
  if (!of.photoUrl) return <Picture name={of.name} photoUrl={of.photoUrl} className={size} />;
  return (
    <>
      <button type="button" aria-label="फोटो बड़ी करो / Make the photo bigger" onClick={() => { setOpen(true); box.current?.showModal(); }} className={cn(PRESS, "relative shrink-0 rounded-xl")}>
        <Picture name={of.name} photoUrl={of.photoUrl} className={size} />
        <span className="absolute right-1 bottom-1 grid size-8 place-items-center rounded-full bg-[#111827]/80 text-white"><ZoomIn className="size-5" aria-hidden="true" /></span>
      </button>
      <dialog ref={box} aria-label={`${of.hindi} / ${of.name}`} onClose={() => setOpen(false)} onClick={() => box.current?.close()} className="m-0 h-dvh max-h-none w-screen max-w-none bg-white p-3 backdrop:bg-white">
        {open && <div className="flex h-full flex-col items-center gap-3 text-center">
          <Name of={of} className="text-xl font-bold" />
          <ItemImage src={of.photoUrl} width={828} alt={of.name} className="min-h-0 w-full flex-1 object-contain" />
          <button type="button" className={cn(PRESS, "flex min-h-16 w-full max-w-xl shrink-0 items-center justify-center gap-3 rounded-2xl bg-[#111827] text-white")}><X className="size-7" aria-hidden="true" /><Both words={["बंद करो", "Close"]} className="text-xl font-bold" small="text-sm" /></button>
        </div>}
      </dialog>
    </>
  );
}

export const Problem = ({ text }: { text: string | null }) => (text ? <p role="alert" className="flex items-start gap-2 rounded-xl bg-[#fee2e2] p-3 text-base font-semibold text-[#991b1b]"><CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />{text}</p> : null);

export function Nothing({ words, action }: { words: Words; action?: { words: Words; go: () => void } }) {
  return (
    <div className="flex flex-col items-center gap-6 px-4 py-16 text-center">
      <Both words={words} className="text-xl font-bold" small="text-base" />
      {action && <button type="button" onClick={action.go} className={cn(PRESS, "min-h-16 rounded-2xl bg-[#111827] px-8 py-2 text-white")}><Both words={action.words} className="text-lg font-bold" small="text-sm" /></button>}
    </div>
  );
}
