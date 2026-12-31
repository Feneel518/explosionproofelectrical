"use server";

import type { Prisma, ShopEntryKind } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/check/permissions";
import { getFinancialYearLabel } from "@/lib/helpers/globalHelpers/financialYear";
import { postStockMovement } from "@/lib/helpers/inventory/postStockMovement";
import { getUntrackedStockIds } from "@/lib/helpers/inventory/stockTracking";
import { withSerializableRetry } from "@/lib/prisma/withSerializableRetry";
import { emptyFloor, getFloor, getLastTerms, getMakerBalances } from "@/lib/shopfloor/queries";
import { afterJalan, castingAmount, kg, nextPlace, PLACE_LABEL, placeFor, type CastingTerms, type MakerKind, type Place, type RateBasis, type Step } from "@/lib/shopfloor/rules";

export type ShopResult = { ok: true; message: string; entryId?: string } | { ok: false; message: string };
type Tx = Prisma.TransactionClient;
type User = { id: string; email?: string | null };
type Move = Omit<Prisma.ShopMoveUncheckedCreateWithoutEntryInput, "qty" | "weightKg" | "accountKg"> & { qty: number; weightKg?: number | null; accountKg?: number };
type EntryInfo = { date?: string | null; workerName?: string | null; notes?: string | null; billNo?: string | null };

const MAX = 1_000_000;
const text = (value: string | null | undefined, max: number) => value?.trim().slice(0, max) || null;
const num = (value: number) => Number(value.toLocaleString("en-US", { maximumFractionDigits: 3, useGrouping: false }));

function pieces(value: number, label: string, allowZero = false) {
  if (!Number.isInteger(value) || value < (allowZero ? 0 : 1) || value > MAX) throw new Error(`Enter ${label} as a whole number.`);
  return value;
}
function weight(value: number, label: string, allowZero = false) {
  if (!Number.isFinite(value) || value < 0 || value > MAX || (!allowZero && kg(value) <= 0)) throw new Error(`Enter ${label} in kg.`);
  return kg(value);
}
function rupees(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0 || value > 10_000_000) throw new Error(`Enter ${label} in rupees.`);
  return Math.round(value * 100) / 100;
}
function percent(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0 || value >= 100) throw new Error(`Enter ${label} between 0 and 99.`);
  return Math.round(value * 100) / 100;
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

async function run(work: (tx: Tx, user: User) => Promise<{ message: string; entryId?: string }>, permission: "production.write" | "master.write" = "production.write"): Promise<ShopResult> {
  const session = await requirePermission(permission);
  try {
    const done = await withSerializableRetry(async (tx) => {
      // One shop, one book: entries are saved one after another.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('shop-book', 0))`;
      return work(tx, session.user);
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

/** With limited tracking on, whatever goes through the shop book is counted from then on. */
async function startCounting(tx: Tx, items: { rawMaterialId?: string | null; castingMasterId?: string | null }[]) {
  const ids = (key: "rawMaterialId" | "castingMasterId") => [...new Set(items.map((item) => item[key]).filter((id): id is string => Boolean(id)))];
  const data = { trackStock: true, stockTrackingStartedAt: new Date() };
  const [raws, castings] = [ids("rawMaterialId"), ids("castingMasterId")];
  if (raws.length) await tx.rawMaterial.updateMany({ where: { id: { in: raws }, trackStock: false }, data });
  if (castings.length) await tx.castingMaster.updateMany({ where: { id: { in: castings }, trackStock: false }, data });
}

/** Refuses to take more pieces or kilograms from a place than are lying there. */
async function checkAvailable(tx: Tx, moves: Pick<Move, "rawMaterialId" | "castingMasterId" | "fromPlace" | "qty">[], undoing = false) {
  const wanted = new Map<string, { raw?: string; casting?: string; place: Place; qty: number }>();
  for (const move of moves) {
    if (!move.fromPlace || !move.qty) continue;
    const key = `${move.rawMaterialId ?? move.castingMasterId}:${move.fromPlace}`;
    const row = wanted.get(key) ?? { raw: move.rawMaterialId ?? undefined, casting: move.castingMasterId ?? undefined, place: move.fromPlace, qty: 0 };
    row.qty += move.qty;
    wanted.set(key, row);
  }
  for (const row of wanted.values()) {
    let have: number, name: string, unit: string;
    if (row.casting) {
      have = ((await getFloor(tx, row.casting)).get(row.casting) ?? emptyFloor())[row.place];
      name = (await tx.castingMaster.findUniqueOrThrow({ where: { id: row.casting }, select: { castingItemName: true } })).castingItemName;
      unit = "pieces";
    } else {
      const raw = await tx.rawMaterial.findUniqueOrThrow({ where: { id: row.raw! }, select: { companyItemName: true, unit: true, stockBalance: { select: { qtyOnHand: true } } } });
      [have, name, unit] = [Number(raw.stockBalance?.qtyOnHand ?? 0), raw.companyItemName, raw.unit];
    }
    if (kg(have) >= kg(row.qty)) continue;
    if (undoing) throw new Error(`${name} from this entry has already moved on. Undo the later entry first.`);
    const place = row.place === "STOCK" ? "in stock" : `at “${PLACE_LABEL[row.place]}”`;
    throw new Error(`${name}: only ${num(Math.max(0, have))} ${unit} ${place}, but ${num(row.qty)} needed.`);
  }
}

/** Mirrors every move in or out of stock into the inventory ledger. `reverse` undoes it. */
async function postStock(tx: Tx, entry: { id: string; label: string; variantId: string | null; qty: number | null; date: Date; actor: string | null; note: string }, moves: Pick<Move, "rawMaterialId" | "castingMasterId" | "fromPlace" | "toPlace" | "qty">[], user: User, reverse = false) {
  // Forced: an entry that moved stock must always be able to move it back.
  const common = { force: true, referenceType: "SHOP_ENTRY" as const, referenceId: entry.id, referenceNo: entry.label, movementDate: entry.date, actorName: entry.actor, createdById: user.id, remarks: reverse ? `Undone: ${entry.note}` : entry.note };
  for (const move of moves) {
    if (!move.qty || (move.fromPlace === "STOCK") === (move.toPlace === "STOCK")) continue;
    const incoming = (move.toPlace === "STOCK") !== reverse;
    await postStockMovement(tx, { ...common, rawMaterialId: move.rawMaterialId, castingMasterId: move.castingMasterId, qty: move.qty, movementType: reverse ? (incoming ? "ADJUST_IN" : "ADJUST_OUT") : incoming ? "IN" : "OUT" });
  }
  if (entry.variantId && entry.qty) await postStockMovement(tx, { ...common, productVariantId: entry.variantId, qty: entry.qty, movementType: reverse ? "ADJUST_OUT" : "IN" });
}

async function save(tx: Tx, user: User, kind: ShopEntryKind, info: EntryInfo & { makerId?: string | null; variantId?: string | null; qty?: number | null; note: string }, moves: Move[]) {
  const date = entryDate(info.date);
  await startCounting(tx, moves);
  await checkAvailable(tx, moves);
  const entryFy = getFinancialYearLabel(date);
  const key = `SHOP_ENTRY:${entryFy}`;
  const { value: entryNo } = await tx.fiscalCounter.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } }, select: { value: true } });
  const entry = await tx.shopEntry.create({
    data: {
      entryNo, entryFy, kind, date, makerId: info.makerId ?? null, variantId: info.variantId ?? null, qty: info.variantId ? info.qty : null,
      billNo: text(info.billNo, 80), workerName: text(info.workerName, 120), notes: text(info.notes, 500), createdById: user.id,
      moves: { create: moves.map((move, sortOrder) => ({ ...move, sortOrder })) },
    },
    select: { id: true, variantId: true, qty: true },
  });
  await postStock(tx, { ...entry, label: `Shop ${entryNo}`, date, actor: text(info.workerName, 120) ?? user.email ?? null, note: info.note }, moves, user);
  return entry.id;
}

async function activeMaker(tx: Tx, id: string) {
  const maker = await tx.castingMaker.findUnique({ where: { id } });
  if (!maker?.isActive) throw new Error("Choose who this is for.");
  return maker;
}
async function activeCasting(tx: Tx, id: string) {
  const casting = await tx.castingMaster.findUnique({ where: { id } });
  if (!casting || casting.deletedAt || casting.status !== "ACTIVE") throw new Error("Choose the casting.");
  return casting;
}
async function metal(tx: Tx, id: string) {
  const row = await tx.rawMaterial.findUnique({ where: { id }, select: { id: true, companyItemName: true, jalanPercent: true, deletedAt: true } });
  if (!row || row.deletedAt || row.jalanPercent == null) throw new Error("Choose the metal.");
  return { id: row.id, name: row.companyItemName, jalanPercent: Number(row.jalanPercent) };
}

// ---------------------------------------------------------------- Metal and makers

export async function giveMetalAction(input: EntryInfo & { makerId: string; rawMaterialId: string; weightKg: number; jalanPercent?: number | null }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const maker = await activeMaker(tx, input.makerId);
    const item = await metal(tx, input.rawMaterialId);
    const given = weight(input.weightKg, "the weight");
    const jalan = percent(input.jalanPercent ?? item.jalanPercent, "jalan");
    const { usable } = afterJalan(given, jalan);
    const entryId = await save(tx, user, "METAL_GIVEN", { ...input, note: `Metal given to ${maker.name}` }, [
      { rawMaterialId: item.id, fromPlace: "STOCK", qty: given, weightKg: given, jalanPercent: jalan, accountKg: usable },
    ]);
    return { entryId, message: `${num(given)} kg ${item.name} given to ${maker.name}.` };
  });
}

/** Unused metal coming back. It was not melted, so the same jalan is taken off his account. */
export async function returnMetalAction(input: EntryInfo & { makerId: string; rawMaterialId: string; weightKg: number; jalanPercent?: number | null }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const maker = await activeMaker(tx, input.makerId);
    const item = await metal(tx, input.rawMaterialId);
    const back = weight(input.weightKg, "the weight");
    const jalan = percent(input.jalanPercent ?? item.jalanPercent, "jalan");
    const entryId = await save(tx, user, "METAL_RETURNED", { ...input, note: `Metal returned by ${maker.name}` }, [
      { rawMaterialId: item.id, toPlace: "STOCK", qty: back, weightKg: back, jalanPercent: jalan, accountKg: -afterJalan(back, jalan).usable },
    ]);
    return { entryId, message: `${num(back)} kg ${item.name} taken back from ${maker.name}.` };
  });
}

/** Corrects a maker's balance to an agreed figure, such as the opening balance. */
export async function setMakerBalanceAction(input: EntryInfo & { makerId: string; balanceKg: number }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const maker = await activeMaker(tx, input.makerId);
    if (!Number.isFinite(input.balanceKg) || Math.abs(input.balanceKg) > MAX) throw new Error("Enter the agreed balance in kg.");
    if (!text(input.notes, 500)) throw new Error("Write why the balance is being set.");
    const current = (await getMakerBalances(tx)).get(maker.id) ?? 0;
    const accountKg = kg(input.balanceKg - current);
    if (!accountKg) throw new Error("The balance is already this much.");
    const entryId = await save(tx, user, "BALANCE_SET", { ...input, note: `Balance set for ${maker.name}` }, [{ qty: 0, accountKg }]);
    return { entryId, message: `${maker.name} now holds ${num(kg(input.balanceKg))} kg.` };
  });
}

export type CastingLineInput = {
  castingMasterId: string; goodQty: number; goodKg: number; badQty: number; badKg: number;
  ready: boolean; ownMaterial: boolean; rateBasis: RateBasis; rate: number; materialRatePerKg: number; reason?: string | null;
};

/** Castings arriving and being checked. Good ones are paid for; bad ones go straight back and stay on his account. */
export async function receiveCastingsAction(input: EntryInfo & { makerId: string; lines: CastingLineInput[] }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const maker = await activeMaker(tx, input.makerId);
    if (!input.lines?.length || input.lines.length > 50) throw new Error("Add the castings that came.");
    const moves: Move[] = [];
    let good = 0, bad = 0;
    for (const line of input.lines) {
      const casting = await activeCasting(tx, line.castingMasterId);
      const goodQty = pieces(line.goodQty, `good pieces of ${casting.castingItemName}`, true);
      const badQty = pieces(line.badQty, `bad pieces of ${casting.castingItemName}`, true);
      if (!goodQty && !badQty) throw new Error(`Enter how many ${casting.castingItemName} came.`);
      const vendor = maker.kind === "VENDOR";
      const terms: CastingTerms = {
        ownMaterial: vendor || line.ownMaterial, rateBasis: line.rateBasis === "PIECE" ? "PIECE" : "KG",
        rate: rupees(line.rate, "the rate"), materialRatePerKg: vendor || !line.ownMaterial ? 0 : rupees(line.materialRatePerKg, "his material rate"),
      };
      // Finished fittings bought by the piece need not be weighed.
      const weightOptional = vendor && terms.rateBasis === "PIECE";
      const goodKg = goodQty ? weight(line.goodKg, `the weight of good ${casting.castingItemName}`, weightOptional) : 0;
      const badKg = badQty ? weight(line.badKg, `the weight of bad ${casting.castingItemName}`, true) : 0;
      good += goodQty; bad += badQty;
      moves.push({
        castingMasterId: casting.id, toPlace: line.ready ? "STOCK" : placeFor(casting, { machined: false, drilled: false }),
        qty: goodQty, weightKg: goodKg || null, accountKg: terms.ownMaterial ? 0 : -goodKg,
        rejectedQty: badQty, rejectedWeightKg: badKg || null, ...terms, amount: castingAmount(goodQty, goodKg, terms).total, reason: text(line.reason, 200),
      });
    }
    const entryId = await save(tx, user, "CASTINGS_IN", { ...input, note: `Castings from ${maker.name}` }, moves);
    return { entryId, message: `${good} good ${good === 1 ? "piece" : "pieces"} received${bad ? `, ${bad} sent back` : ""}.` };
  });
}

// ---------------------------------------------------------------- Sections

type RejectTo = { to: "MAKER"; makerId: string } | { to: "SCRAP"; rawMaterialId: string | null };

async function saveReject(tx: Tx, user: User, info: EntryInfo, input: { castingMasterId: string; place: Place; qty: number; weightKg: number; reason?: string | null } & RejectTo) {
  const casting = await activeCasting(tx, input.castingMasterId);
  const qty = pieces(input.qty, "the bad pieces");
  const reason = text(input.reason, 200);
  if (input.to === "MAKER") {
    const maker = await activeMaker(tx, input.makerId);
    const last = (await getLastTerms(tx, { makerId: maker.id, castingMasterId: casting.id })).get(`${maker.id}:${casting.id}`);
    const terms = last ?? { ownMaterial: maker.kind === "VENDOR", rateBasis: maker.rateBasis, rate: Number(maker.defaultRate), materialRatePerKg: 0 };
    const weightKg = weight(input.weightKg, "the weight of the bad pieces", terms.ownMaterial && terms.rateBasis === "PIECE");
    const { total } = castingAmount(qty, weightKg, terms);
    return save(tx, user, "REJECT", { ...info, makerId: maker.id, note: `${casting.castingItemName} sent back to ${maker.name}` }, [
      { castingMasterId: casting.id, fromPlace: input.place, qty, weightKg: weightKg || null, accountKg: terms.ownMaterial ? 0 : weightKg, ...terms, amount: total ? -total : 0, reason },
    ]);
  }
  const scrap = input.rawMaterialId ? await metal(tx, input.rawMaterialId) : null;
  const weightKg = weight(input.weightKg, "the weight of the bad pieces", !scrap);
  return save(tx, user, "REJECT", { ...info, note: `${casting.castingItemName} rejected in the shop` }, [
    { castingMasterId: casting.id, fromPlace: input.place, qty, weightKg: weightKg || null, reason },
    ...(scrap ? [{ rawMaterialId: scrap.id, toPlace: "STOCK" as const, qty: weightKg, weightKg }] : []),
  ]);
}

export async function doWorkAction(input: EntryInfo & {
  castingMasterId: string; place: Place; step: Step; goodQty: number;
  bad?: ({ qty: number; weightKg: number; reason?: string | null } & RejectTo) | null;
}): Promise<ShopResult> {
  return run(async (tx, user) => {
    const casting = await activeCasting(tx, input.castingMasterId);
    const goodQty = pieces(input.goodQty, "the pieces done", true);
    if (!goodQty && !input.bad) throw new Error("Enter how many pieces are done.");
    const toPlace = nextPlace(input.place, input.step, casting);
    let entryId: string | undefined;
    if (goodQty) entryId = await save(tx, user, "WORK", { ...input, note: `${casting.castingItemName} work done` }, [{ castingMasterId: casting.id, fromPlace: input.place, toPlace, qty: goodQty, reason: input.step }]);
    if (input.bad) {
      const rejectId = await saveReject(tx, user, input, { castingMasterId: casting.id, place: input.place, ...input.bad });
      entryId ??= rejectId;
    }
    return { entryId, message: goodQty ? `${goodQty} ${casting.castingItemName}: ${toPlace === "STOCK" ? "now in stock" : `moved to “${PLACE_LABEL[toPlace]}”`}.` : "Bad pieces saved." };
  });
}

export async function rejectCastingAction(input: EntryInfo & { castingMasterId: string; place: Place; qty: number; weightKg: number; reason?: string | null } & RejectTo): Promise<ShopResult> {
  return run(async (tx, user) => ({ entryId: await saveReject(tx, user, input, input), message: "Bad pieces saved." }));
}

/** A bought part damaged in the shop. */
export async function rejectPartAction(input: EntryInfo & { rawMaterialId: string; qty: number; reason?: string | null }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const raw = await tx.rawMaterial.findUnique({ where: { id: input.rawMaterialId }, select: { id: true, companyItemName: true, deletedAt: true } });
    if (!raw || raw.deletedAt) throw new Error("Choose the part.");
    if ((await getUntrackedStockIds(tx, { rawMaterialIds: [raw.id] })).rawMaterialIds.has(raw.id)) throw new Error(`${raw.companyItemName} is not counted in stock, so there is nothing to remove.`);
    if (!Number.isFinite(input.qty) || kg(input.qty) <= 0 || input.qty > MAX) throw new Error("Enter how many are damaged.");
    const entryId = await save(tx, user, "REJECT", { ...input, note: `${raw.companyItemName} damaged` }, [{ rawMaterialId: raw.id, fromPlace: "STOCK", qty: kg(input.qty), reason: text(input.reason, 200) }]);
    return { entryId, message: "Damaged parts removed from stock." };
  });
}

/** Sets a place to what was physically counted. */
export async function countAction(input: EntryInfo & { castingMasterId?: string | null; rawMaterialId?: string | null; place: Place; counted: number }): Promise<ShopResult> {
  return run(async (tx, user) => {
    let have: number, item: Pick<Move, "castingMasterId" | "rawMaterialId">, name: string;
    if (input.castingMasterId) {
      const casting = await activeCasting(tx, input.castingMasterId);
      pieces(input.counted, "the count", true);
      have = ((await getFloor(tx, casting.id)).get(casting.id) ?? emptyFloor())[input.place];
      [item, name] = [{ castingMasterId: casting.id }, casting.castingItemName];
    } else {
      const row = await metal(tx, input.rawMaterialId ?? "");
      weight(input.counted, "the counted weight", true);
      if (input.place !== "STOCK") throw new Error("Metal is counted in the godown.");
      const balance = await tx.stockBalance.findUnique({ where: { rawMaterialId: row.id }, select: { qtyOnHand: true } });
      have = Number(balance?.qtyOnHand ?? 0);
      [item, name] = [{ rawMaterialId: row.id }, row.name];
      await tx.rawMaterial.updateMany({ where: { id: row.id, inventoryActivatedAt: null }, data: { inventoryActivatedAt: new Date(), inventoryActivationSource: "OPENING_COUNT" } });
    }
    const change = kg(input.counted - have);
    if (!change) return { message: `${name} already matches your count.` };
    const entryId = await save(tx, user, "COUNT", { ...input, note: `${name} counted` }, [{ ...item, qty: Math.abs(change), ...(change > 0 ? { toPlace: input.place } : { fromPlace: input.place }) }]);
    return { entryId, message: `${name} set to ${num(input.counted)}.` };
  });
}

// ---------------------------------------------------------------- Assembly

export async function assembleAction(input: EntryInfo & { variantId: string; qty: number }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const qty = pieces(input.qty, "how many were assembled");
    const bom = await tx.variantBom.findFirst({ where: { variantId: input.variantId, isActive: true }, select: { items: { select: { rawMaterialId: true, castingMasterId: true, qtyPerUnit: true } } } });
    if (!bom?.items.length) throw new Error("Make a parts list for this product first.");
    // Parts that are not counted in stock are left out, so they never hold up assembly.
    const uncounted = await getUntrackedStockIds(tx, {
      rawMaterialIds: bom.items.flatMap((item) => item.rawMaterialId ?? []), castingMasterIds: bom.items.flatMap((item) => item.castingMasterId ?? []),
    });
    const parts = new Map<string, Move>();
    for (const { rawMaterialId, castingMasterId, qtyPerUnit } of bom.items) {
      const id = rawMaterialId ?? castingMasterId;
      if (!id || uncounted.rawMaterialIds.has(id) || uncounted.castingMasterIds.has(id)) continue;
      const part = parts.get(id) ?? { rawMaterialId, castingMasterId, fromPlace: "STOCK", qty: 0 };
      part.qty = kg(part.qty + Number(qtyPerUnit) * qty);
      parts.set(id, part);
    }
    const entryId = await save(tx, user, "ASSEMBLY", { ...input, qty, note: "Used in assembly" }, [...parts.values()]);
    return { entryId, message: `${qty} assembled and ready to sell.` };
  });
}

// ---------------------------------------------------------------- Undo

export async function undoEntryAction(entryId: string): Promise<ShopResult> {
  return run(async (tx, user) => {
    const entry = await tx.shopEntry.findUnique({ where: { id: entryId }, include: { moves: { orderBy: { sortOrder: "asc" } } } });
    if (!entry) throw new Error("Entry not found.");
    if (entry.undoneAt) throw new Error("This entry is already undone.");
    const moves = entry.moves.map((move) => ({ rawMaterialId: move.rawMaterialId, castingMasterId: move.castingMasterId, fromPlace: move.fromPlace, toPlace: move.toPlace, qty: Number(move.qty) }));
    await checkAvailable(tx, moves.map((move) => ({ ...move, fromPlace: move.toPlace })), true);
    if (entry.variantId && entry.qty) {
      const balance = await tx.stockBalance.findUnique({ where: { productVariantId: entry.variantId }, select: { qtyOnHand: true } });
      if (Number(balance?.qtyOnHand ?? 0) < entry.qty) throw new Error("These products are already sold or sent out.");
    }
    await tx.shopEntry.update({ where: { id: entry.id }, data: { undoneAt: new Date(), undoneById: user.id } });
    await postStock(tx, { id: entry.id, label: `Shop ${entry.entryNo}`, variantId: entry.variantId, qty: entry.qty, date: new Date(), actor: user.email ?? null, note: `entry ${entry.entryNo}` }, moves, user, true);
    return { message: `Entry ${entry.entryNo} undone.` };
  });
}

// ---------------------------------------------------------------- Setup

export async function saveMakerAction(input: { id?: string | null; name: string; kind: MakerKind; phone?: string | null; rateBasis: RateBasis; defaultRate: number; isActive?: boolean }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const name = text(input.name, 120);
    if (!name) throw new Error("Enter the name.");
    if (!["FOUNDRY", "DIE_HOLDER", "VENDOR"].includes(input.kind) || !["KG", "PIECE"].includes(input.rateBasis)) throw new Error("Choose what kind of maker this is.");
    const twin = await tx.castingMaker.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
    if (twin) throw new Error(`${name} is already in the list.`);
    const data = { name, kind: input.kind, phone: text(input.phone, 40), rateBasis: input.rateBasis, defaultRate: rupees(input.defaultRate, "the rate"), isActive: input.isActive ?? true, updatedById: user.id };
    if (input.id) await tx.castingMaker.update({ where: { id: input.id }, data });
    else await tx.castingMaker.create({ data: { ...data, createdById: user.id } });
    return { message: `${name} saved.` };
  });
}

export async function saveMetalAction(input: { rawMaterialId: string; jalanPercent: number | null; tolerancePercent?: number | null }): Promise<ShopResult> {
  return run(async (tx) => {
    const raw = await tx.rawMaterial.findUnique({ where: { id: input.rawMaterialId }, select: { companyItemName: true, unit: true, deletedAt: true } });
    if (!raw || raw.deletedAt) throw new Error("Choose the metal.");
    if (!/^(kgs?|kilograms?)\.?$/i.test(raw.unit.trim())) throw new Error(`${raw.companyItemName} is counted in ${raw.unit}. Change its unit to Kg in Raw materials first.`);
    await tx.rawMaterial.update({ where: { id: input.rawMaterialId }, data: input.jalanPercent == null
      ? { jalanPercent: null, weightTolerancePercent: null }
      : { jalanPercent: percent(input.jalanPercent, "jalan"), weightTolerancePercent: percent(input.tolerancePercent ?? 0, "the weight difference allowed") } });
    if (input.jalanPercent != null) await startCounting(tx, [{ rawMaterialId: input.rawMaterialId }]);
    return { message: `${raw.companyItemName} saved.` };
  });
}

export async function saveCastingSetupAction(input: { castingMasterId: string; needsMachining: boolean; needsDrilling: boolean; needsPainting: boolean; standardWeightKg: number | null; photoUrl: string | null }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const casting = await activeCasting(tx, input.castingMasterId);
    const photoUrl = text(input.photoUrl, 500);
    if (photoUrl && !photoUrl.startsWith("https://")) throw new Error("Upload the photo again.");
    await tx.castingMaster.update({ where: { id: casting.id }, data: {
      needsMachining: Boolean(input.needsMachining), needsDrilling: Boolean(input.needsDrilling), needsPainting: Boolean(input.needsPainting), photoUrl,
      standardWeightKg: input.standardWeightKg == null ? null : weight(input.standardWeightKg, "the usual weight"), updatedById: user.id,
    } });
    return { message: `${casting.castingItemName} saved.` };
  });
}

/** Adds one shared part to the parts lists of several products. Products that already have it are left alone. */
export async function addPartToProductsAction(input: { castingMasterId?: string | null; rawMaterialId?: string | null; qtyPerUnit: number; variantIds: string[] }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const qtyPerUnit = pieces(input.qtyPerUnit, "pieces per product");
    const variantIds = [...new Set(input.variantIds)];
    if (!variantIds.length || variantIds.length > 100) throw new Error("Choose the products that use this part.");
    const part = input.castingMasterId
      ? { componentType: "CASTING" as const, castingMasterId: (await activeCasting(tx, input.castingMasterId)).id }
      : { componentType: "RAW_MATERIAL" as const, rawMaterialId: input.rawMaterialId ?? "" };
    if (part.componentType === "RAW_MATERIAL" && !(await tx.rawMaterial.findFirst({ where: { id: part.rawMaterialId, deletedAt: null }, select: { id: true } }))) throw new Error("Choose the part.");
    if ((await tx.productVariant.count({ where: { id: { in: variantIds } } })) !== variantIds.length) throw new Error("One of these products no longer exists.");
    let added = 0;
    for (const variantId of variantIds) {
      const bom = await tx.variantBom.upsert({ where: { variantId }, create: { variantId, createdById: user.id, updatedById: user.id }, update: { updatedById: user.id }, select: { id: true, items: { select: { rawMaterialId: true, castingMasterId: true, sortOrder: true } } } });
      if (bom.items.some((item) => (item.castingMasterId ?? item.rawMaterialId) === (part.castingMasterId ?? part.rawMaterialId))) continue;
      await tx.variantBomItem.create({ data: { bomId: bom.id, ...part, qtyPerUnit, sortOrder: Math.max(-1, ...bom.items.map((item) => item.sortOrder)) + 1 } });
      added += 1;
    }
    return { message: added ? `Added to ${added} ${added === 1 ? "product" : "products"}.` : "These products already have this part." };
  });
}
