"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { closestCenter, DndContext, DragOverlay, MeasuringStrategy, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from "@dnd-kit/core";
import { Boxes, PackageCheck, Plus, Wrench, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { moveWorkAction } from "@/lib/actions/dashboard/manufacturing/shop/shopActions";
import { fmt } from "@/lib/shopfloor/format";
import type { AssemblyJob, Buildable } from "@/lib/shopfloor/queries";
import { cellKey, doneAt, goingOn, moveCells, placeWith, plansFor, STEP_LABEL, stepNames, STEPS, type Cell, type Plan } from "@/lib/shopfloor/rules";
import { cn } from "@/lib/utils";
import { CastingCard, columnOf, JobCard, tone, type ColumnKey } from "./BoardCards";
import { pendingText, SheetBody, sheetTitle, type Sheet } from "./BoardSheets";
import { STEP_ICON, type FloorCasting, type Shared } from "./SectionBoard";
import { ActionDialog, SearchBox, useSearch, useShopAction } from "./ui";
import styles from "./board.module.css";

/** Long columns show this many cards first, so the board stays quick with hundreds of castings. */
const PAGE = 30;
const COLUMNS: { key: ColumnKey; title: string; icon: LucideIcon; empty: string }[] = [
  { key: "stock", title: "In stock", icon: Boxes, empty: "New castings wait here." },
  ...STEPS.map((step) => ({ key: step, title: STEP_LABEL[step], icon: STEP_ICON[step], empty: `Drop castings here to start ${STEP_LABEL[step].toLowerCase()}.` })),
  { key: "ready", title: "Ready to assemble", icon: PackageCheck, empty: "Castings come here when every stage is done. Drop one here to mark all its work done." },
  { key: "assembly", title: "In assembly", icon: Wrench, empty: "Drop a ready casting here to start assembly." },
];
/** Completed, but still lying in its section. These go below the ones being worked on. */
const finished = (cell: Cell) => Boolean(cell.work && !goingOn(cell));
type Picked = { casting: FloorCasting; cell: Cell };
type Change = { id: string; from: Cell; to: Omit<Cell, "qty">; qty: number };

/** A product card lies inside the assembly column, so it wins when the pointer is over both. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const job = hits.find((hit) => String(hit.id).startsWith("job:"));
  return job ? [job] : hits.length ? hits : closestCenter(args);
};

export function Board({ castings, jobs, products, ...shared }: { castings: FloorCasting[]; jobs: AssemblyJob[]; products: Buildable[] } & Shared) {
  const { run } = useShopAction();
  const [floor, change] = React.useOptimistic(castings, (rows, { id, from, to, qty }: Change) => rows.map((row) => (row.id === id ? { ...row, cells: moveCells(row.cells, from, to, qty) } : row)));
  const [dragging, setDragging] = React.useState<Picked | null>(null);
  const [sheet, setSheet] = React.useState<Sheet | null>(null);
  const [open, setOpen] = React.useState(false);
  const [more, setMore] = React.useState<Partial<Record<ColumnKey, number>>>({});
  const scroller = React.useRef<HTMLDivElement>(null);
  const { query, setQuery, found } = useSearch(floor, (row) => row.search);
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }));

  // Several people use the board, so catch up when this tab is opened again.
  const router = useRouter();
  React.useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [router]);

  const go = (next: Sheet) => { setSheet(next); setOpen(true); };
  const close = () => setOpen(false);

  /** Shows the move at once and saves it. The card goes back if it could not be saved. */
  const move = (casting: FloorCasting, cell: Cell, plan: Plan, qty: number) => {
    close();
    const place = placeWith(cell.place, plan.done, casting);
    run(() => moveWorkAction({ date: shared.today, castingMasterId: casting.id, place: cell.place, work: cell.work, done: plan.done, to: plan.work, qty }),
      undefined, () => change({ id: casting.id, from: cell, to: { place, work: place === "STOCK" ? null : plan.work }, qty }));
  };

  /** Why these pieces cannot go to a column, or null when they can. */
  const refusal = ({ casting, cell }: Picked, column: ColumnKey): string | null => {
    if (column === "assembly") return columnOf(cell) === "ready" ? null : `${casting.name}: ${pendingText(casting, cell)} still pending.`;
    if (plansFor(casting, cell, column).length) return null;
    return column === "stock" || column === "ready" ? "" : `${casting.name} does not need ${stepNames([column])}.`;
  };

  const drop = ({ over }: DragEndEvent) => {
    const picked = dragging;
    setDragging(null);
    if (!picked || !over || !shared.canWrite) return;
    const { casting, cell } = picked;
    const target = String(over.id);
    const job = target.startsWith("job:") ? jobs.find((row) => `job:${row.variantId}` === target) : undefined;
    const column = job ? "assembly" : (target as ColumnKey);
    if (column === columnOf(cell)) return;
    const why = refusal(picked, column);
    if (why != null) { if (why) toast.error(why); return; }
    if (column === "assembly") {
      const part = job?.missing.find((row) => row.id === casting.id);
      if (job && !part) { toast.error(job.parts.some((row) => row.id === casting.id) ? `${job.title} already has every ${casting.name} it needs.` : `${casting.name} is not in the parts list of ${job.title}.`); return; }
      go(job ? { kind: "add", job, partId: casting.id } : { kind: "pick", casting });
      return;
    }
    const to = column;
    const plans = plansFor(casting, cell, to);
    if (cell.qty === 1 && plans.length === 1) move(casting, cell, plans[0], 1);
    else go({ kind: "move", casting, cell, to });
  };

  const cards = (key: ColumnKey) => found.flatMap((casting) => casting.cells.filter((cell) => cell.qty > 0 && cell.place !== "ASSEMBLY" && columnOf(cell) === key).map((cell) => ({ casting, cell }))).sort((a, b) => Number(finished(a.cell)) - Number(finished(b.cell)));
  const head = sheet && sheetTitle(sheet);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full sm:w-72"><SearchBox label="Search casting or product" value={query} onChange={setQuery} /></div>
        {shared.canWrite && <p className="text-sm text-muted-foreground max-sm:hidden">Drag a card to move it, or click it for more.</p>}
      </div>
      <DndContext id="shop-board" autoScroll={{ acceleration: 2.5, threshold: { x: 0.18, y: 0.15 } }} sensors={sensors} collisionDetection={collision} measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={({ active }) => { setDragging((active.data.current as Picked) ?? null); navigator.vibrate?.(12); }} onDragEnd={drop} onDragCancel={() => setDragging(null)}>
        <nav aria-label="Go to column" className="-mx-3 flex gap-2 overflow-x-auto px-3 sm:hidden" style={{ scrollbarWidth: "none" }}>
          {COLUMNS.map(({ key, title, icon: Icon }) => (
            <button key={key} type="button" style={tone(key)} onClick={() => scroller.current?.querySelector(`[data-column="${key}"]`)?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" })}
              className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-white/5 px-4 text-sm ring-1 ring-white/10 ring-inset"><Icon className="size-4 text-(--tone)" aria-hidden="true" />{title}<span className="font-semibold tabular-nums">{fmt(key === "assembly" ? jobs.reduce((sum, job) => sum + job.qty, 0) : cards(key).reduce((sum, { cell }) => sum + cell.qty, 0))}</span></button>
          ))}
        </nav>
        <div ref={scroller} className={cn("-mx-3 grid auto-cols-[84%] grid-flow-col gap-3 overflow-x-auto px-3 pb-3 sm:-mx-4 sm:auto-cols-[minmax(15.5rem,1fr)] sm:px-4 xl:-mx-8 xl:px-8", styles.board, !dragging && "max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-3")}>
          {COLUMNS.map((column) => {
            const rows = column.key === "assembly" ? [] : cards(column.key);
            const total = column.key === "assembly" ? jobs.reduce((sum, job) => sum + job.qty, 0) : rows.reduce((sum, { cell }) => sum + cell.qty, 0);
            const shown = PAGE + (more[column.key] ?? 0);
            const home = dragging && columnOf(dragging.cell) === column.key;
            const allowed = dragging && !home ? refusal(dragging, column.key) == null : null;
            return (
              <Column key={column.key} id={column.key} title={column.title} icon={column.icon} total={total} allowed={allowed} action={column.key === "assembly" && shared.canWrite && <Button size="icon" variant="ghost" className="size-9 rounded-full" aria-label="Start assembly" onClick={() => go({ kind: "pick", casting: null })}><Plus /></Button>}>
                <AnimatePresence mode="popLayout" initial={false}>
                  {column.key === "assembly"
                    ? jobs.map((job) => <Slot key={job.variantId}><JobDrop job={job} active={Boolean(dragging && job.missing.some((part) => part.id === dragging.casting.id))}>{(over) => <JobCard job={job} over={over} canWrite={shared.canWrite} onOpen={() => go({ kind: "job", job })} onAdd={() => go({ kind: "add", job })} onFinish={() => go({ kind: "finish", job })} />}</JobDrop></Slot>)
                    : rows.slice(0, shown).map(({ casting, cell }) => (
                      <Slot key={cellKey(casting.id, cell)}>
                        <DragCard id={cellKey(casting.id, cell)} picked={{ casting, cell }} disabled={!shared.canWrite}>
                          <CastingCard casting={casting} cell={cell} canWrite={shared.canWrite} onOpen={() => go({ kind: "casting", casting, cell })} onSome={() => go({ kind: "some", casting, cell })} onUndo={() => go({ kind: "undo", casting, cell, step: cell.work! })}
                            onDone={() => move(casting, cell, { label: "", done: [...doneAt(cell.place), cell.work!], work: cell.work, kind: "done" }, cell.qty)} />
                        </DragCard>
                      </Slot>
                    ))}
                </AnimatePresence>
                {rows.length > shown && <Button type="button" variant="outline" className="h-11 w-full rounded-xl border-white/15 bg-white/5" onClick={() => setMore((now) => ({ ...now, [column.key]: (now[column.key] ?? 0) + PAGE }))}>Show more, {fmt(rows.length - shown)} left</Button>}
                {!(rows.length || (column.key === "assembly" && jobs.length)) && <p className="grid min-h-32 place-items-center rounded-2xl border border-dashed border-white/12 px-6 text-center text-sm text-muted-foreground">{query && column.key !== "assembly" ? "Nothing found here." : column.empty}</p>}
              </Column>
            );
          })}
        </div>
        <DragOverlay dropAnimation={{ duration: 260, easing: "cubic-bezier(.2,.9,.25,1)" }}>
          {dragging && <motion.div initial={{ rotate: 0, scale: 1 }} animate={{ rotate: 2.5, scale: 1.04 }} transition={{ type: "spring", stiffness: 420, damping: 22 }} className="cursor-grabbing"><CastingCard {...dragging} lifted canWrite={shared.canWrite} /></motion.div>}
        </DragOverlay>
      </DndContext>
      {sheet && head && (
        <ActionDialog {...head} open={open} onOpenChange={setOpen}>
          {() => <SheetBody key={`${sheet.kind}${"to" in sheet ? sheet.to : ""}`} sheet={sheet} {...shared} {...{ jobs, products, go, close, move }} />}
        </ActionDialog>
      )}
    </MotionConfig>
  );
}

function Column({ id, title, icon: Icon, total, allowed, action, children }: { id: ColumnKey; title: string; icon: LucideIcon; total: number; allowed: boolean | null; action?: React.ReactNode; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section ref={setNodeRef} data-column={id} aria-label={title} style={tone(id)}
      className={cn("flex h-[calc(100dvh-16rem)] min-h-112 snap-start flex-col rounded-3xl", styles.column, allowed === false && "opacity-45", allowed && (isOver ? styles.columnOver : styles.columnOpen))}>
      <header className="flex min-h-14 items-center gap-2.5 px-4 pt-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-(--tone)/15 text-(--tone)"><Icon className="size-4.5" aria-hidden="true" /></span>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h2>
        {action}
        <span className="rounded-full bg-white/8 px-2.5 py-1 text-xs font-semibold tabular-nums">{fmt(total)}</span>
      </header>
      <div className={cn("flex-1 space-y-3 overflow-y-auto p-3", styles.list)}>{children}</div>
    </section>
  );
}

const Slot = ({ ref, children }: { ref?: React.Ref<HTMLDivElement>; children: React.ReactNode }) => (
  <motion.div ref={ref} layout initial={{ opacity: 0, scale: 0.9, y: 14 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.92 }} transition={{ type: "spring", stiffness: 480, damping: 36 }}>{children}</motion.div>
);

function DragCard({ id, picked, disabled, children }: { id: string; picked: Picked; disabled: boolean; children: React.ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id, data: picked, disabled });
  return <div ref={setNodeRef} {...listeners} className={cn("touch-manipulation transition-opacity", !disabled && "cursor-grab", isDragging && "opacity-30")}>{children}</div>;
}

function JobDrop({ job, active, children }: { job: AssemblyJob; active: boolean; children: (over: boolean) => React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `job:${job.variantId}`, disabled: !active });
  return <div ref={setNodeRef}>{children(isOver)}</div>;
}
