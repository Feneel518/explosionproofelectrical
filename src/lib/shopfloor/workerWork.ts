import "server-only";
import { prisma } from "@/lib/prisma/db";
import { catalogItemTitle } from "@/lib/products/catalogNames";
import { istToday } from "./format";
import { dayOf, groupDays, monthRange, type WorkerHistory } from "./history";
import { hindiName, toHindi } from "./hindiName";
import { getAssemblyJobs, getBuildables, getCells } from "./queries";
import { canMake, pilesFor, REJECT_WAITING, sendOptions, STEPS, type Section, type Step } from "./rules";
import { withOrder } from "./workOrder";

/**
 * One thing a worker can report. `mine` was sent to the section, the rest is lying ready and can be picked up.
 * `max` is the most that can be entered; null when nothing limits it. `done` is the work already on the pieces, `first` what should be done before.
 */
export type WorkItem = { key: string; name: string; hindi: string; photoUrl: string | null; search: string; mine: boolean; qty: number | null; max: number | null; missing: Short[]; done: Step[]; first: Step[] };
/** A part an assembly still needs. */
export type Short = { id: string; name: string; photoUrl: string | null };

/** Pieces with the most work already done come first: they are the likely next ones. Pieces that should go to another section before are last. */
async function stepItems(step: Step): Promise<WorkItem[]> {
  const cells = await getCells();
  const castings = await prisma.castingMaster.findMany({
    where: { id: { in: [...cells.keys()] }, status: "ACTIVE", deletedAt: null }, orderBy: { castingItemName: "asc" },
    select: { id: true, castingItemName: true, description: true, castingCode: true, photoUrl: true, needsMachining: true, needsDrilling: true, needsPainting: true },
  });
  return castings.flatMap((casting) => {
    const hindi = hindiName(casting), { castingItemName: name, photoUrl } = casting;
    return pilesFor(step, withOrder(casting), cells.get(casting.id) ?? []).map(({ place, ...pile }): WorkItem => (
      { key: `${casting.id}:${place}:${pile.mine ? "mine" : "more"}`, name, hindi, photoUrl, search: `${name} ${hindi} ${casting.castingCode ?? ""}`, missing: [], ...pile }));
  }).sort((a, b) => Number(a.first.length > 0) - Number(b.first.length > 0) || b.done.length - a.done.length);
}

async function assemblyItems(): Promise<WorkItem[]> {
  const [jobs, products] = await Promise.all([getAssemblyJobs(), getBuildables()]);
  const short = jobs.flatMap((job) => (job.canFinish < job.qty ? job.missing.map((part) => part.id) : []));
  const castings = short.length ? await prisma.castingMaster.findMany({ where: { id: { in: short } }, select: { id: true, castingItemName: true, description: true } }) : [];
  const partName = ({ id, name }: { id: string; name: string }) => { const casting = castings.find((row) => row.id === id), hindi = casting ? hindiName(casting) : toHindi(name); return hindi === name ? name : `${hindi} (${name})`; };
  const named = (title: string) => { const hindi = toHindi(title); return { name: title, hindi, search: `${title} ${hindi}` }; };
  return [
    ...jobs.map((job): WorkItem => ({ key: `job:${job.variantId}`, ...named(job.title), photoUrl: job.photoUrl, mine: true, qty: job.qty, max: job.canFinish, missing: job.canFinish < job.qty ? job.missing.map(({ id, name }) => ({ id, name: partName({ id, name }), photoUrl: job.parts.find((part) => part.id === id)?.photoUrl ?? null })) : [], done: [], first: [] })),
    ...products.flatMap((product): WorkItem[] => {
      const max = canMake(product.parts);
      return max === 0 ? [] : [{ key: `new:${product.variantId}`, ...named(product.title), photoUrl: product.photoUrl, mine: false, qty: max, max, missing: [], done: [], first: [] }];
    }),
  ];
}

export const getWorkItems = (section: Section) => (section === "ASSEMBLY" ? assemblyItems() : stepItems(section));

const startOfToday = () => new Date(`${istToday()}T00:00:00+05:30`);
const WORKER_KINDS = ["WORK", "ASSEMBLY", "ASSEMBLY_DONE"] as const;
const own = (workerId: string) => ({ createdById: workerId, undoneAt: null, kind: { in: [...WORKER_KINDS, "REJECT" as const] } });
/** What a worker may take back: their own entry, made today. */
export const ownToday = (workerId: string) => ({ ...own(workerId), createdAt: { gte: startOfToday() } });

/** `next` is where the pieces can be sent, `sentTo` where they were. `bad` is what is wrong with rejected pieces; once `decided`, only the office can change them. */
export type DoneToday = { id: string; name: string; hindi: string; photoUrl: string | null; qty: number; time: string; next: { to: Step; qty: number }[]; sentTo: Step | null; bad: string | null; decided: boolean };

const variantSelect = { select: { variant: true, displayName: true, product: { select: { name: true, displayName: true } }, images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } } } } as const;

/** What an entry was about: the product put together, or else the casting worked on. */
type About = { variant: { variant: string; displayName: string | null; product: { name: string; displayName: string | null }; images: { url: string }[] } | null; moves: { rawMaterial: { companyItemName: string } | null; castingMaster: { castingItemName: string; description: string | null; photoUrl: string | null } | null }[] };
function about({ variant, moves }: About) {
  const casting = variant ? null : moves[0]?.castingMaster, name = variant ? catalogItemTitle(variant.product, variant) : casting?.castingItemName ?? moves[0]?.rawMaterial?.companyItemName ?? "";
  return { name, hindi: casting ? hindiName(casting) : toHindi(name), photoUrl: (variant ? variant.images[0]?.url : casting?.photoUrl) ?? null };
}
// Scrap metal from bad pieces comes in with the same entry and is not pieces.
const pieces = ({ qty, moves }: { qty: number | null; moves: { qty: unknown; fromPlace: unknown }[] }) => qty ?? moves.reduce((sum, move) => sum + (move.fromPlace ? Number(move.qty) : 0), 0);
const rawName = { rawMaterial: { select: { companyItemName: true } } } as const;

export async function getDoneToday({ id: workerId, section }: { id: string; section: Section }): Promise<DoneToday[]> {
  const entries = await prisma.shopEntry.findMany({
    where: ownToday(workerId), orderBy: { createdAt: "desc" },
    select: { id: true, kind: true, notes: true, qty: true, createdAt: true, variant: variantSelect, moves: { orderBy: { sortOrder: "asc" }, select: { qty: true, fromPlace: true, toPlace: true, toWork: true, reason: true, castingMaster: true, ...rawName } } },
  });
  return entries.map((entry) => {
    const { id, createdAt, variant, moves } = entry, casting = variant ? null : moves[0]?.castingMaster, rejected = entry.kind === "REJECT";
    return {
      id, time: createdAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }), ...about(entry), qty: pieces(entry),
      bad: rejected ? moves[0]?.reason ?? "" : null, decided: rejected && entry.notes !== REJECT_WAITING,
      next: casting && !rejected && section !== "ASSEMBLY" ? sendOptions(moves.map((move) => ({ place: move.toPlace, qty: Number(move.qty) })), section, withOrder(casting)) : [],
      sentTo: moves.find((move) => move.toWork && move.toWork !== section)?.toWork ?? null,
    };
  });
}

/** Everything the worker entered in a month, by day. Work taken back is left out. */
export async function getWorkerHistory({ id: workerId, section }: { id: string; section: Section }, month: string): Promise<WorkerHistory> {
  const { start, end } = monthRange(month), at = { select: { createdAt: true } } as const;
  const [entries, before, after] = await Promise.all([
    prisma.shopEntry.findMany({
      where: { ...own(workerId), createdAt: { gte: start, lt: end } }, orderBy: { createdAt: "desc" },
      select: { createdAt: true, kind: true, qty: true, variantId: true, variant: variantSelect, moves: { orderBy: { sortOrder: "asc" }, select: { qty: true, reason: true, fromPlace: true, fromWork: true, castingMasterId: true, rawMaterialId: true, ...rawName, castingMaster: { select: { castingItemName: true, description: true, photoUrl: true } } } } },
    }),
    prisma.shopEntry.findFirst({ where: { ...own(workerId), createdAt: { lt: start } }, orderBy: { createdAt: "desc" }, ...at }),
    prisma.shopEntry.findFirst({ where: { ...own(workerId), createdAt: { gte: end } }, orderBy: { createdAt: "asc" }, ...at }),
  ]);
  const days = groupDays(entries.map((entry) => {
    const [move] = entry.moves, bad = entry.kind === "REJECT", step = STEPS.find((row) => row === move?.reason);
    // Bad pieces keep what is wrong with them instead of the work.
    const where = bad ? move?.fromWork ?? (move?.fromPlace === "STOCK" ? "ASSEMBLY" : section) : entry.variantId || !step ? "ASSEMBLY" : step;
    return { at: entry.createdAt, key: entry.variantId ?? move?.castingMasterId ?? move?.rawMaterialId ?? "", ...about(entry), section: where, qty: pieces(entry), bad };
  }));
  const monthOf = (row: { createdAt: Date } | null) => row && dayOf(row.createdAt).slice(0, 7);
  return { month, total: days.reduce((sum, day) => sum + day.total, 0), bad: days.reduce((sum, day) => sum + day.bad, 0), days, before: monthOf(before), after: monthOf(after) };
}

/** Good pieces each worker reported today, for the office. */
export async function getTodayTotals(workerIds: string[]) {
  const rows = await prisma.shopEntry.findMany({ where: { ...ownToday(""), createdById: { in: workerIds }, kind: { in: [...WORKER_KINDS] } }, select: { createdById: true, qty: true, moves: { select: { qty: true, fromPlace: true } } } });
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.createdById!, (totals.get(row.createdById!) ?? 0) + pieces(row));
  return totals;
}

/** One part of a product, for reporting it bad. `max` is how many are in stock. */
export type ProductPart = { key: string; name: string; hindi: string; photoUrl: string | null; max: number };
export async function getProductParts(variantId: string): Promise<ProductPart[]> {
  const parts = (await getBuildables([variantId]))[0]?.parts.filter((part) => part.counted) ?? [];
  const castings = await prisma.castingMaster.findMany({ where: { id: { in: parts.flatMap((part) => (part.type === "CASTING" ? part.id : [])) } }, select: { id: true, castingItemName: true, description: true } });
  return parts.map(({ key, id, name, photoUrl, inStock }) => { const casting = castings.find((row) => row.id === id); return { key, name, hindi: casting ? hindiName(casting) : toHindi(name), photoUrl, max: Math.max(0, Math.floor(inStock)) }; });
}
