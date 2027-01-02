"use client";

import type { CSSProperties, ReactNode } from "react";
import { Check, CheckCheck, Plus, Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { fmt, fmtDay } from "@/lib/shopfloor/format";
import type { AssemblyJob, JobPart } from "@/lib/shopfloor/queries";
import { doneAt, goingOn, neededSteps, STEP_LABEL, type Cell, type Needs, type Step } from "@/lib/shopfloor/rules";
import { cn } from "@/lib/utils";
import { STEP_ICON, type FloorCasting } from "./SectionBoard";
import { ItemPicture } from "./ui";
import styles from "./board.module.css";

export type ColumnKey = "stock" | Step | "ready" | "assembly";
export const TONE: Record<ColumnKey, string> = { stock: "#9fb6cc", MACHINING: "#62b6ff", DRILLING: "#ffc857", PAINTING: "#f08bd0", ready: "#4fdc9c", assembly: "#ff8a3d" };
export const tone = (key: ColumnKey) => ({ "--tone": TONE[key] }) as CSSProperties;
export const columnOf = (cell: Cell): ColumnKey => cell.work ?? (cell.place === "STOCK" ? "ready" : "stock");

const SHORT: Record<Step, string> = { MACHINING: "Machine", DRILLING: "Drill", PAINTING: "Paint" };

/** One pill for each step this casting needs: ticked, going on, or still to do. */
export function StepTrack({ casting, cell }: { casting: Needs; cell: Cell }) {
  const done = doneAt(cell.place);
  const steps = neededSteps(casting);
  if (!steps.length) return null;
  return (
    <ul className="flex gap-1">
      {steps.map((step) => {
        const state = done.includes(step) ? "done" : cell.work === step ? "going" : "pending";
        const Icon = state === "done" ? Check : STEP_ICON[step];
        return (
          <li key={step} style={{ "--step": TONE[step] } as CSSProperties}
            className={cn("flex flex-auto items-center justify-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] leading-4 font-medium",
              state === "done" && "bg-[#4fdc9c]/20 text-[#8ff0c0]", state === "going" && cn(styles.going, "text-white"), state === "pending" && "text-muted-foreground ring-1 ring-white/12 ring-inset")}>
            <Icon className="size-3 shrink-0" strokeWidth={state === "done" ? 3 : 2} aria-hidden="true" />
            <span aria-hidden="true">{SHORT[step]}</span>
            <span className="sr-only">{STEP_LABEL[step]} {state === "done" ? "done" : state === "going" ? "going on" : "pending"}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Head({ name, hindi, photoUrl, qty, note, onOpen }: { name: string; hindi?: string; photoUrl: string | null; qty: number; note: string; onOpen?: () => void }) {
  return (
    <div className="flex items-start gap-3">
      <ItemPicture name={name} photoUrl={photoUrl} className={cn("size-14 rounded-xl text-sm ring-1 ring-white/10", photoUrl ? "p-1" : "bg-white/8 text-white/70")} />
      <div className="min-w-0 flex-1 pt-0.5">
        {/* The name covers the whole card, so a tap anywhere opens it. */}
        <button type="button" onClick={onOpen} className="line-clamp-2 text-left text-sm leading-snug font-semibold outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-ring">{name}</button>
        {hindi && hindi !== name && <p lang="hi" className="line-clamp-2 text-[13px] leading-snug text-white/80">{hindi}</p>}
        <p className="mt-1 text-xs text-muted-foreground">{note}</p>
      </div>
      <p className="text-right text-[1.75rem] leading-none font-bold tracking-tight tabular-nums">{fmt(qty)}</p>
    </div>
  );
}

const Actions = ({ children }: { children: ReactNode }) => <div className="relative z-10 flex gap-2">{children}</div>;

export function CastingCard({ casting, cell, lifted, canWrite, onOpen, onDone, onSome, onUndo }: { casting: FloorCasting; cell: Cell; lifted?: boolean; canWrite?: boolean; onOpen?: () => void; onDone?: () => void; onSome?: () => void; onUndo?: () => void }) {
  const column = columnOf(cell);
  const going = goingOn(cell);
  const left = neededSteps(casting).filter((step) => !doneAt(cell.place).includes(step)).length;
  const note = column === "ready" ? "All work done" : going ? `In ${STEP_LABEL[going].toLowerCase()}` : `${left} pending`;
  return (
    <article style={tone(column)} className={cn("relative space-y-3 rounded-2xl p-3 select-none", styles.card, lifted && styles.lifted)}>
      <Head name={casting.name} hindi={casting.hindi} photoUrl={casting.photoUrl} qty={cell.qty} note={note} onOpen={onOpen} />
      <StepTrack casting={casting} cell={cell} />
      {going && canWrite && (
        <Actions>
          <Button type="button" onClick={onDone} className="h-10 flex-1 rounded-xl bg-[#4fdc9c] font-semibold text-[#06281a] hover:bg-[#74e8b3]"><Check strokeWidth={3} />{cell.qty > 1 ? `All ${fmt(cell.qty)} done` : "Done"}</Button>
          {cell.qty > 1 && <Button type="button" variant="outline" onClick={onSome} className="h-10 rounded-xl border-white/15 bg-white/5 px-3.5">Some</Button>}
        </Actions>
      )}
      {cell.work && !going && (
        <div className="flex items-center gap-2">
          <p className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#4fdc9c]/15 text-sm font-semibold text-[#8ff0c0]"><Check className="size-4" strokeWidth={3} aria-hidden="true" />Completed</p>
          {canWrite && <Actions><Button type="button" variant="outline" onClick={onUndo} className="h-10 rounded-xl border-white/15 bg-white/5 px-3.5"><Undo2 />Undo</Button></Actions>}
        </div>
      )}
    </article>
  );
}

/** A product being assembled, with how much of each part has reached the table. */
export function JobCard({ job, over, canWrite, onOpen, onAdd, onFinish }: { job: AssemblyJob; over?: boolean; canWrite?: boolean; onOpen?: () => void; onAdd?: () => void; onFinish?: () => void }) {
  const parts = [...job.parts].sort((a, b) => a.held / (a.need || 1) - b.held / (b.need || 1));
  const shown = parts.slice(0, 4);
  const canAdd = job.missing.some((part) => part.inStock > 0);
  return (
    <article style={tone("assembly")} className={cn("relative space-y-3 rounded-2xl p-3", styles.card, over && styles.target)}>
      <Head name={job.title} photoUrl={job.photoUrl} qty={job.qty} note={`Started ${fmtDay(job.since)}`} onOpen={onOpen} />
      {shown.length > 0 && <ul className="space-y-2">{shown.map((part) => <PartBar key={part.key} part={part} />)}</ul>}
      {parts.length > shown.length && <p className="text-xs text-muted-foreground">and {parts.length - shown.length} more {parts.length - shown.length === 1 ? "part" : "parts"}</p>}
      {canWrite && (
        <Actions>
          {canAdd && <Button type="button" onClick={onAdd} className="h-10 flex-1 rounded-xl font-semibold"><Plus strokeWidth={3} />Add parts</Button>}
          <Button type="button" variant="outline" disabled={job.canFinish < 1} onClick={onFinish} className="h-10 flex-1 rounded-xl border-white/15 bg-white/5"><CheckCheck />Finished</Button>
        </Actions>
      )}
    </article>
  );
}

export function PartBar({ part: { name, need, held, inStock, coming } }: { part: JobPart }) {
  const full = held >= need;
  const waiting = [inStock > 0 && `${fmt(inStock)} ready to add`, coming > 0 && `${fmt(coming)} in work`].filter(Boolean).join(", ");
  return (
    <li className="text-xs">
      <div className="flex items-baseline justify-between gap-2"><span className="truncate">{name}</span><span className={cn("shrink-0 tabular-nums", full ? "text-[#8ff0c0]" : "text-[#ffd09b]")}>{fmt(held)} of {fmt(need)}</span></div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className={cn("h-full rounded-full transition-[width] duration-500", full ? "bg-[#4fdc9c]" : "bg-[#ff8a3d]")} style={{ width: `${need ? Math.min(100, (held / need) * 100) : 100}%` }} /></div>
      {!full && waiting && <p className="mt-1 text-muted-foreground">{waiting}</p>}
    </li>
  );
}
