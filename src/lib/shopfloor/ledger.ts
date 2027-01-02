import "server-only";
import type { Prisma, ShopEntryKind } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getFinancialYearLabel } from "@/lib/helpers/globalHelpers/financialYear";
import { postStockMovement } from "@/lib/helpers/inventory/postStockMovement";
import { withSerializableRetry } from "@/lib/prisma/withSerializableRetry";
import { getCells, getInAssembly } from "./queries";
import { getUntrackedStockIds } from "@/lib/helpers/inventory/stockTracking";
import { cellLabel, kg, partsLeaving, type NeededPart, type Place, type Step } from "./rules";

export type Tx = Prisma.TransactionClient;
export type User = { id: string; email?: string | null; name?: string | null };
export type Move = Omit<Prisma.ShopMoveUncheckedCreateWithoutEntryInput, "qty" | "weightKg" | "accountKg"> & { qty: number; weightKg?: number | null; accountKg?: number };
/** `id` is made by the phone, so a save sent twice on a bad line is found again instead of counted twice. */
export type EntryInfo = { date?: string | null; workerName?: string | null; notes?: string | null; billNo?: string | null; id?: string };

export const text = (value: string | null | undefined, max: number) => value?.trim().slice(0, max) || null;
export const num = (value: number) => Number(value.toLocaleString("en-US", { maximumFractionDigits: 3, useGrouping: false }));
/** Entries that add finished products to stock. */
export const FINISHES: ShopEntryKind[] = ["ASSEMBLY", "ASSEMBLY_DONE"];

/** One shop, one book: entries are saved one after another. */
export const lockShopBook = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('shop-book', 0))`;

export type ShopResult = { ok: true; message: string; entryId?: string; next?: { to: Step; qty: number }[] } | { ok: false; message: string };

/** Saves one thing in the shop book, for someone already checked to be allowed to. */
export async function runShop(user: User, work: (tx: Tx, user: User) => Promise<{ message: string; entryId?: string }>): Promise<ShopResult> {
  try {
    const done = await withSerializableRetry(async (tx) => {
      await lockShopBook(tx);
      return work(tx, user);
    });
    revalidatePath("/dashboard/manufacturing", "layout");
    revalidatePath("/dashboard/inventory", "layout");
    return { ok: true, ...done };
  } catch (error) {
    console.error("Shop entry failed", error);
    // Database errors carry a code and internal detail; the messages thrown here do not.
    const readable = error instanceof Error && !("code" in error) && !error.name.startsWith("Prisma");
    return { ok: false, message: readable ? error.message : "This could not be saved. Reload the page and try again." };
  }
}

/** Dates come from date inputs and mean that day in India. Today keeps the current time. */
function entryDate(value?: string | null) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (!value || value === today) return new Date();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00+05:30`) : new Date(NaN);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  if (value > today) throw new Error("The date cannot be in the future.");
  return date;
}

/** With limited tracking on, whatever goes through the shop book is counted from then on. */
export async function startCounting(tx: Tx, items: { rawMaterialId?: string | null; castingMasterId?: string | null }[]) {
  const ids = (key: "rawMaterialId" | "castingMasterId") => [...new Set(items.map((item) => item[key]).filter((id): id is string => Boolean(id)))];
  const data = { trackStock: true, stockTrackingStartedAt: new Date() };
  const [raws, castings] = [ids("rawMaterialId"), ids("castingMasterId")];
  if (raws.length) await tx.rawMaterial.updateMany({ where: { id: { in: raws }, trackStock: false }, data });
  if (castings.length) await tx.castingMaster.updateMany({ where: { id: { in: castings }, trackStock: false }, data });
}

/** Pieces lying at a place with this work going on, or with none. */
export const piecesAt = async (tx: Tx, castingMasterId: string, place: Place, work: Step | null = null) =>
  (await getCells(tx, castingMasterId)).get(castingMasterId)?.find((cell) => cell.place === place && cell.work === work)?.qty ?? 0;

/** Refuses to take more pieces or kilograms from a place than are lying there. */
export async function checkAvailable(tx: Tx, moves: Pick<Move, "rawMaterialId" | "castingMasterId" | "fromPlace" | "fromWork" | "qty">[], undoing = false) {
  const wanted = new Map<string, { raw?: string; casting?: string; place: Place; work: Step | null; qty: number }>();
  for (const move of moves) {
    // Pieces in assembly belong to one product and are checked against it.
    if (!move.fromPlace || move.fromPlace === "ASSEMBLY" || !move.qty) continue;
    const key = `${move.rawMaterialId ?? move.castingMasterId}:${move.fromPlace}:${move.fromWork ?? ""}`;
    const row = wanted.get(key) ?? { raw: move.rawMaterialId ?? undefined, casting: move.castingMasterId ?? undefined, place: move.fromPlace, work: move.fromWork ?? null, qty: 0 };
    row.qty += move.qty;
    wanted.set(key, row);
  }
  for (const row of wanted.values()) {
    let have: number, name: string, unit: string;
    if (row.casting) {
      have = await piecesAt(tx, row.casting, row.place, row.work);
      name = (await tx.castingMaster.findUniqueOrThrow({ where: { id: row.casting }, select: { castingItemName: true } })).castingItemName;
      unit = "pieces";
    } else {
      const raw = await tx.rawMaterial.findUniqueOrThrow({ where: { id: row.raw! }, select: { companyItemName: true, unit: true, stockBalance: { select: { qtyOnHand: true } } } });
      [have, name, unit] = [Number(raw.stockBalance?.qtyOnHand ?? 0), raw.companyItemName, raw.unit];
    }
    if (kg(have) >= kg(row.qty)) continue;
    if (undoing) throw new Error(`${name} from this entry has already moved on. Undo the later entry first.`);
    const place = row.place === "STOCK" ? "in stock" : `at “${cellLabel(row)}”`;
    throw new Error(`${name}: only ${num(Math.max(0, have))} ${unit} ${place}, but ${num(row.qty)} needed.`);
  }
}

/** Mirrors every move in or out of stock into the inventory ledger. `reverse` undoes it. */
export async function postStock(tx: Tx, entry: { id: string; kind: ShopEntryKind; label: string; variantId: string | null; qty: number | null; date: Date; actor: string | null; note: string }, moves: Pick<Move, "rawMaterialId" | "castingMasterId" | "fromPlace" | "toPlace" | "qty">[], user: User, reverse = false, allowNegative = false) {
  // Forced: an entry that moved stock must always be able to move it back.
  const common = { force: true, allowNegative, referenceType: "SHOP_ENTRY" as const, referenceId: entry.id, referenceNo: entry.label, movementDate: entry.date, actorName: entry.actor, createdById: user.id, remarks: reverse ? `Undone: ${entry.note}` : entry.note };
  for (const move of moves) {
    if (!move.qty || (move.fromPlace === "STOCK") === (move.toPlace === "STOCK")) continue;
    const incoming = (move.toPlace === "STOCK") !== reverse;
    await postStockMovement(tx, { ...common, rawMaterialId: move.rawMaterialId, castingMasterId: move.castingMasterId, qty: move.qty, movementType: reverse ? (incoming ? "ADJUST_IN" : "ADJUST_OUT") : incoming ? "IN" : "OUT" });
  }
  if (entry.variantId && entry.qty && FINISHES.includes(entry.kind)) await postStockMovement(tx, { ...common, productVariantId: entry.variantId, qty: entry.qty, movementType: reverse ? "ADJUST_OUT" : "IN" });
}

export async function save(tx: Tx, user: User, kind: ShopEntryKind, info: EntryInfo & { makerId?: string | null; variantId?: string | null; qty?: number | null; note: string }, moves: Move[], allowShort = false) {
  const date = entryDate(info.date);
  await startCounting(tx, moves);
  if (!allowShort) await checkAvailable(tx, moves);
  const entryFy = getFinancialYearLabel(date);
  const key = `SHOP_ENTRY:${entryFy}`;
  const { value: entryNo } = await tx.fiscalCounter.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } }, select: { value: true } });
  const entry = await tx.shopEntry.create({
    data: {
      ...(info.id && { id: info.id }), entryNo, entryFy, kind, date, makerId: info.makerId ?? null, variantId: info.variantId ?? null, qty: info.variantId ? info.qty : null,
      billNo: text(info.billNo, 80), workerName: text(info.workerName, 120), notes: text(info.notes, 500), createdById: user.id,
      moves: { create: moves.map((move, sortOrder) => ({ ...move, sortOrder })) },
    },
    select: { id: true, kind: true, variantId: true, qty: true },
  });
  await postStock(tx, { ...entry, label: `Shop ${entryNo}`, date, actor: text(info.workerName, 120) ?? user.email ?? null, note: info.note }, moves, user, false, allowShort);
  return entry.id;
}

/** The parts list of a product, without the parts that are not counted in stock, so those never hold up assembly. Null when it has no parts list. */
export async function neededParts(tx: Tx, variantId: string): Promise<NeededPart[] | null> {
  const bom = await tx.variantBom.findFirst({ where: { variantId, isActive: true }, select: { items: { orderBy: { sortOrder: "asc" }, select: { rawMaterialId: true, castingMasterId: true, qtyPerUnit: true } } } });
  if (!bom?.items.length) return null;
  const uncounted = await getUntrackedStockIds(tx, {
    rawMaterialIds: bom.items.flatMap((item) => item.rawMaterialId ?? []), castingMasterIds: bom.items.flatMap((item) => item.castingMasterId ?? []),
  });
  const parts = new Map<string, NeededPart>();
  for (const { rawMaterialId, castingMasterId, qtyPerUnit } of bom.items) {
    const id = castingMasterId ?? rawMaterialId;
    if (!id || uncounted.rawMaterialIds.has(id) || uncounted.castingMasterIds.has(id)) continue;
    const part = parts.get(id) ?? { rawMaterialId: castingMasterId ? null : rawMaterialId, castingMasterId, perUnit: 0 };
    part.perUnit = kg(part.perUnit + Number(qtyPerUnit));
    parts.set(id, part);
  }
  return [...parts.values()];
}

/** Moves started pieces out of assembly: finished and ready to sell, or put back on the shelf. `allowShort` is for invoices, which are never refused for short parts. */
export async function leaveAssembly(tx: Tx, user: User, info: EntryInfo & { variantId: string; qty: number }, finished: boolean, allowShort = false) {
  const job = (await getInAssembly(tx, info.variantId)).get(info.variantId);
  const { table, stock } = partsLeaving(job?.parts ?? [], (await neededParts(tx, info.variantId)) ?? [], job?.qty ?? 0, info.qty, finished);
  const moves = [
    ...table.map((part): Move => ({ ...part, fromPlace: "ASSEMBLY", toPlace: finished ? null : "STOCK" })),
    ...stock.map((part): Move => ({ ...part, fromPlace: "STOCK", toPlace: null })),
  ];
  return save(tx, user, finished ? "ASSEMBLY_DONE" : "ASSEMBLY_BACK", { ...info, note: finished ? "Assembly finished" : "Put back from assembly" }, moves, allowShort);
}

/** Takes the counted parts of a product off the shelf. */
export async function takeParts(tx: Tx, variantId: string, qty: number, toPlace: "ASSEMBLY" | null) {
  const needed = await neededParts(tx, variantId);
  if (!needed) throw new Error("Make a parts list for this product first.");
  return needed.map(({ perUnit, ...part }): Move => ({ ...part, fromPlace: "STOCK", toPlace, qty: kg(perUnit * qty) }));
}

/** Takes an entry back. The entry stays in the book, marked as undone. */
export async function undoEntry(tx: Tx, user: User, entryId: string) {
  const entry = await tx.shopEntry.findUnique({ where: { id: entryId }, include: { moves: { orderBy: { sortOrder: "asc" } } } });
  if (!entry) throw new Error("Entry not found.");
  if (entry.undoneAt) throw new Error("This entry is already undone.");
  const moves = entry.moves.map((move) => ({ rawMaterialId: move.rawMaterialId, castingMasterId: move.castingMasterId, fromPlace: move.fromPlace, toPlace: move.toPlace, fromWork: move.fromWork, toWork: move.toWork, qty: Number(move.qty) }));
  await checkAvailable(tx, moves.map((move) => ({ ...move, fromPlace: move.toPlace, fromWork: move.toWork })), true);
  if (entry.kind === "ASSEMBLY_START" && entry.variantId && (await tx.shopEntry.count({ where: { kind: "ASSEMBLY_ADD", variantId: entry.variantId, undoneAt: null, createdAt: { gt: entry.createdAt } } }))) {
    const since = await tx.shopEntry.count({ where: { kind: { in: ["ASSEMBLY_DONE", "ASSEMBLY_BACK"] }, variantId: entry.variantId, undoneAt: null, createdAt: { gt: entry.createdAt } } });
    throw new Error(since ? "Some of these are already finished or put back. Undo the later entry first." : "Parts were added to these later. Undo that entry first.");
  }
  if ((entry.kind === "ASSEMBLY_START" || entry.kind === "ASSEMBLY_ADD") && entry.variantId) {
    const job = (await getInAssembly(tx, entry.variantId)).get(entry.variantId);
    const gone = moves.some((move) => (job?.parts.find((part) => part.rawMaterialId === move.rawMaterialId && part.castingMasterId === move.castingMasterId)?.qty ?? 0) < move.qty);
    if ((job?.qty ?? 0) < (entry.qty ?? 0) || gone) throw new Error("Some of these are already finished or put back. Undo the later entry first.");
  }
  if (entry.variantId && entry.qty && FINISHES.includes(entry.kind)) {
    const balance = await tx.stockBalance.findUnique({ where: { productVariantId: entry.variantId }, select: { qtyOnHand: true } });
    if (Number(balance?.qtyOnHand ?? 0) < entry.qty) throw new Error("These products are already sold or sent out.");
  }
  await tx.shopEntry.update({ where: { id: entry.id }, data: { undoneAt: new Date(), undoneById: user.id } });
  await postStock(tx, { id: entry.id, kind: entry.kind, label: `Shop ${entry.entryNo}`, variantId: entry.variantId, qty: entry.qty, date: new Date(), actor: user.email ?? user.name ?? null, note: `entry ${entry.entryNo}` }, moves, user, true);
  return { message: `Entry ${entry.entryNo} undone.` };
}
