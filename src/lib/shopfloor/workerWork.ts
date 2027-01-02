import "server-only";
import { prisma } from "@/lib/prisma/db";
import { catalogItemTitle } from "@/lib/products/catalogNames";
import { istToday } from "./format";
import { hindiName, toHindi } from "./hindiName";
import { getAssemblyJobs, getBuildables, getCells } from "./queries";
import { canMake, cellsFor, doneAt, sendOptions, type Section, type Step } from "./rules";

/**
 * One thing a worker can report. `mine` was sent to the section, the rest is lying ready and can be picked up.
 * `max` is the most that can be entered; null when nothing limits it.
 */
export type WorkItem = { key: string; name: string; hindi: string; photoUrl: string | null; search: string; mine: boolean; qty: number | null; max: number | null; missing: string[] };

/** Castings with the most work already done come first: they are the likely next ones. */
async function stepItems(step: Step): Promise<WorkItem[]> {
  const cells = await getCells();
  const castings = await prisma.castingMaster.findMany({
    where: { id: { in: [...cells.keys()] }, status: "ACTIVE", deletedAt: null }, orderBy: { castingItemName: "asc" },
    select: { id: true, castingItemName: true, description: true, castingCode: true, photoUrl: true, needsMachining: true, needsDrilling: true, needsPainting: true },
  });
  return castings.flatMap((casting) => {
    const rows = cellsFor(step, casting, cells.get(casting.id) ?? []);
    const max = rows.reduce((sum, row) => sum + row.qty, 0);
    if (!max) return [];
    const mine = rows.reduce((sum, row) => sum + (row.mine ? row.qty : 0), 0);
    const hindi = hindiName(casting);
    return [{ done: doneAt(rows[0].place).length, item: { key: casting.id, name: casting.castingItemName, hindi, photoUrl: casting.photoUrl, search: `${casting.castingItemName} ${hindi} ${casting.castingCode ?? ""}`, mine: mine > 0, qty: mine || max, max, missing: [] } satisfies WorkItem }];
  }).sort((a, b) => b.done - a.done).map((row) => row.item);
}

async function assemblyItems(): Promise<WorkItem[]> {
  const [jobs, products] = await Promise.all([getAssemblyJobs(), getBuildables()]);
  const short = jobs.flatMap((job) => (job.canFinish < job.qty ? job.missing.map((part) => part.id) : []));
  const castings = short.length ? await prisma.castingMaster.findMany({ where: { id: { in: short } }, select: { id: true, castingItemName: true, description: true } }) : [];
  const partName = ({ id, name }: { id: string; name: string }) => { const casting = castings.find((row) => row.id === id), hindi = casting ? hindiName(casting) : toHindi(name); return hindi === name ? name : `${hindi} (${name})`; };
  const named = (title: string) => { const hindi = toHindi(title); return { name: title, hindi, search: `${title} ${hindi}` }; };
  return [
    ...jobs.map((job): WorkItem => ({ key: `job:${job.variantId}`, ...named(job.title), photoUrl: job.photoUrl, mine: true, qty: job.qty, max: job.canFinish, missing: job.canFinish < job.qty ? job.missing.map(partName) : [] })),
    ...products.flatMap((product): WorkItem[] => {
      const max = canMake(product.parts);
      return max === 0 ? [] : [{ key: `new:${product.variantId}`, ...named(product.title), photoUrl: product.photoUrl, mine: false, qty: max, max, missing: [] }];
    }),
  ];
}

export const getWorkItems = (section: Section) => (section === "ASSEMBLY" ? assemblyItems() : stepItems(section));

const startOfToday = () => new Date(`${istToday()}T00:00:00+05:30`);
const WORKER_KINDS = ["WORK", "ASSEMBLY", "ASSEMBLY_DONE"] as const;
/** What a worker may take back: their own entry, made today. */
export const ownToday = (workerId: string) => ({ createdById: workerId, undoneAt: null, createdAt: { gte: startOfToday() }, kind: { in: [...WORKER_KINDS] } });

/** `next` is where the pieces can be sent, `sentTo` where they were. */
export type DoneToday = { id: string; name: string; hindi: string; qty: number; time: string; next: { to: Step; qty: number }[]; sentTo: Step | null };

export async function getDoneToday({ id: workerId, section }: { id: string; section: Section }): Promise<DoneToday[]> {
  const entries = await prisma.shopEntry.findMany({
    where: ownToday(workerId), orderBy: { createdAt: "desc" },
    select: { id: true, qty: true, createdAt: true, variant: { select: { variant: true, displayName: true, product: { select: { name: true, displayName: true } } } }, moves: { orderBy: { sortOrder: "asc" }, select: { qty: true, toPlace: true, toWork: true, castingMaster: true } } },
  });
  return entries.map(({ id, qty, createdAt, variant, moves }) => {
    const casting = variant ? null : moves[0]?.castingMaster, title = variant ? catalogItemTitle(variant.product, variant) : casting?.castingItemName ?? "";
    return {
      id, time: createdAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }),
      name: title, hindi: casting ? hindiName(casting) : toHindi(title),
      next: casting && section !== "ASSEMBLY" ? sendOptions(moves.map((move) => ({ place: move.toPlace, qty: Number(move.qty) })), section, casting) : [],
      sentTo: moves.find((move) => move.toWork && move.toWork !== section)?.toWork ?? null,
      qty: qty ?? moves.reduce((sum, move) => sum + Number(move.qty), 0),
    };
  });
}

/** Pieces each worker reported today, for the office. */
export async function getTodayTotals(workerIds: string[]) {
  const rows = await prisma.shopEntry.findMany({ where: { ...ownToday(""), createdById: { in: workerIds } }, select: { createdById: true, qty: true, moves: { select: { qty: true } } } });
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.createdById!, (totals.get(row.createdById!) ?? 0) + (row.qty ?? row.moves.reduce((sum, move) => sum + Number(move.qty), 0)));
  return totals;
}
