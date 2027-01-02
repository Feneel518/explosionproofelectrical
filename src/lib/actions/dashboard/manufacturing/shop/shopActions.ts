"use server";

import { requirePermission } from "@/lib/check/permissions";
import { getUntrackedStockIds } from "@/lib/helpers/inventory/stockTracking";
import { withHindi } from "@/lib/shopfloor/hindiName";
import { withMachiningLast } from "@/lib/shopfloor/workOrder";
import { checkAvailable, leaveAssembly, neededParts, num, piecesAt, postStock, runShop, save, startCounting, takeParts, text, undoEntry, type EntryInfo, type Move, type ShopResult as Result, type Tx, type User } from "@/lib/shopfloor/ledger";
import { getCells, getInAssembly, getLastTerms, getMakerBalances } from "@/lib/shopfloor/queries";
import { afterJalan, castingAmount, COUNT_MANY_MAX, COUNT_PLACES, doneAt, goingOn, kg, money, neededSteps, nextPlace, placeFor, placeWith, REJECT_DECIDED, REJECT_WAITING, shareOut, stepNames, STEPS, stepsAt, type CastingTerms, type MakerKind, type Place, type RateBasis, type Step } from "@/lib/shopfloor/rules";

export type ShopResult = Result;
const MAX = 1_000_000;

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

async function run(work: (tx: Tx, user: User) => Promise<{ message: string; entryId?: string }>, permission: "production.write" | "master.write" = "production.write"): Promise<ShopResult> {
  const session = await requirePermission(permission);
  return runShop(session.user, work);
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

type RejectInput = { weightKg: number; reason?: string | null } & RejectTo;

/** What bad pieces do to the maker's bill and metal, or to our scrap. */
async function rejectTerms(tx: Tx, casting: { id: string; castingItemName: string }, qty: number, input: RejectInput) {
  if (input.to === "MAKER") {
    const maker = await activeMaker(tx, input.makerId);
    const last = (await getLastTerms(tx, { makerId: maker.id, castingMasterId: casting.id })).get(`${maker.id}:${casting.id}`);
    const terms = last ?? { ownMaterial: maker.kind === "VENDOR", rateBasis: maker.rateBasis, rate: Number(maker.defaultRate), materialRatePerKg: 0 };
    const weightKg = weight(input.weightKg, "the weight of the bad pieces", terms.ownMaterial && terms.rateBasis === "PIECE");
    return { maker, terms, weightKg, amount: castingAmount(qty, weightKg, terms).total, scrap: null };
  }
  const scrap = input.rawMaterialId ? await metal(tx, input.rawMaterialId) : null;
  return { maker: null, terms: null, weightKg: weight(input.weightKg, "the weight of the bad pieces", !scrap), amount: 0, scrap };
}

async function saveReject(tx: Tx, user: User, info: EntryInfo, input: { castingMasterId: string; place: Place; work?: Step | null; qty: number } & RejectInput) {
  const casting = await activeCasting(tx, input.castingMasterId);
  if (!COUNT_PLACES.includes(input.place)) throw new Error("Choose where the bad pieces are.");
  const qty = pieces(input.qty, "the bad pieces");
  const { maker, terms, weightKg, amount, scrap } = await rejectTerms(tx, casting, qty, input);
  return save(tx, user, "REJECT", { ...info, makerId: maker?.id, note: maker ? `${casting.castingItemName} sent back to ${maker.name}` : `${casting.castingItemName} rejected in the shop` }, [
    { castingMasterId: casting.id, fromPlace: input.place, fromWork: input.work ?? null, qty, weightKg: weightKg || null, ...(terms && { ...terms, accountKg: terms.ownMaterial ? 0 : weightKg, amount: amount ? -amount : 0 }), reason: text(input.reason, 200) },
    ...(scrap ? [{ rawMaterialId: scrap.id, toPlace: "STOCK" as const, qty: weightKg, weightKg }] : []),
  ]);
}

/** The office's answer to bad pieces a worker reported: back to the maker, or spoiled by us. The pieces already left the floor when they were reported. */
export async function decideRejectAction({ entryId, ...input }: { entryId: string } & RejectInput): Promise<ShopResult> {
  return run(async (tx, user) => {
    const entry = typeof entryId === "string" ? await tx.shopEntry.findFirst({ where: { id: entryId, kind: "REJECT", notes: REJECT_WAITING, undoneAt: null }, include: { moves: { orderBy: { sortOrder: "asc" }, include: { castingMaster: { select: { id: true, castingItemName: true } } } } } }) : null;
    if (!entry) throw new Error("These were already decided, or the worker took them back.");
    const casting = entry.moves[0].castingMaster, reason = text(input.reason, 200);
    // A bought part has no foundry and no metal: it is only written off.
    if (!casting) {
      if (input.to !== "SCRAP") throw new Error("Choose where the bad pieces go.");
      await tx.shopEntry.update({ where: { id: entry.id }, data: { notes: REJECT_DECIDED, moves: { updateMany: { where: {}, data: { reason } } } } });
      return { entryId: entry.id, message: "Written off." };
    }
    const qtys = entry.moves.map((move) => Number(move.qty)), qty = qtys.reduce((sum, row) => sum + row, 0);
    const { maker, terms, weightKg, amount, scrap } = await rejectTerms(tx, casting, qty, input);
    const weights = shareOut(weightKg, qtys, kg), amounts = shareOut(amount, qtys, money);
    for (const [index, move] of entry.moves.entries()) {
      await tx.shopMove.update({ where: { id: move.id }, data: { reason, weightKg: weights[index] || null, ...(terms && { ...terms, accountKg: terms.ownMaterial ? 0 : weights[index], amount: amounts[index] ? -amounts[index] : 0 }) } });
    }
    const date = new Date();
    // He is charged on the day it is decided, so a month that is already settled with him does not change.
    await tx.shopEntry.update({ where: { id: entry.id }, data: { notes: REJECT_DECIDED, ...(maker && { makerId: maker.id, date }) } });
    if (scrap) {
      const move: Move = { rawMaterialId: scrap.id, toPlace: "STOCK", qty: weightKg, weightKg, sortOrder: entry.moves.length };
      await startCounting(tx, [move]);
      await tx.shopMove.create({ data: { ...move, entryId: entry.id } });
      await postStock(tx, { id: entry.id, kind: entry.kind, label: `Shop ${entry.entryNo}`, variantId: null, qty: null, date, actor: entry.workerName, note: `${casting.castingItemName} rejected in the shop` }, [move], user);
    }
    return { entryId: entry.id, message: maker ? `${num(qty)} sent back to ${maker.name}.` : scrap ? `${num(weightKg)} kg added to ${scrap.name}.` : "Written off." };
  });
}

/** Undoing what the office decided about a worker's bad pieces only takes that answer back: they are still bad, and wait again. Null for any other entry. */
async function reopenReject(tx: Tx, user: User, entryId: string) {
  const entry = await tx.shopEntry.findFirst({ where: { id: entryId, kind: "REJECT", notes: REJECT_DECIDED, undoneAt: null }, include: { moves: true } });
  if (!entry) return null;
  const scrap = entry.moves.flatMap(({ id, rawMaterialId, toPlace, qty }) => (toPlace ? [{ id, rawMaterialId, toPlace, qty: Number(qty) }] : []));
  await checkAvailable(tx, scrap.map((move) => ({ ...move, fromPlace: move.toPlace })), true);
  await postStock(tx, { id: entry.id, kind: entry.kind, label: `Shop ${entry.entryNo}`, variantId: null, qty: null, date: new Date(), actor: user.email ?? user.name ?? null, note: `entry ${entry.entryNo}` }, scrap, user, true);
  await tx.shopMove.deleteMany({ where: { id: { in: scrap.map((move) => move.id) } } });
  await tx.shopMove.updateMany({ where: { entryId: entry.id }, data: { weightKg: null, accountKg: 0, ownMaterial: false, rateBasis: null, rate: null, materialRatePerKg: null, amount: 0 } });
  await tx.shopEntry.update({ where: { id: entry.id }, data: { notes: REJECT_WAITING, makerId: null, date: entry.createdAt } });
  return { message: "Waiting in Bad pieces again." };
}

/**
 * Any move on the board. `done` is the work that is done afterwards, so a step can be completed, or marked not done again, and `to` is the section the pieces are in.
 */
export async function moveWorkAction(input: EntryInfo & { castingMasterId: string; place: Place; work?: Step | null; done: Step[]; to: Step | null; qty: number }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const casting = await activeCasting(tx, input.castingMasterId);
    const qty = pieces(input.qty, "how many pieces");
    const name = casting.castingItemName, work = input.work ?? null;
    if (!COUNT_PLACES.includes(input.place)) throw new Error("Choose where the pieces are.");
    const before = doneAt(input.place), done = STEPS.filter((step) => input.done.includes(step));
    const toPlace = placeWith(input.place, done, casting);
    const toWork = toPlace === "STOCK" ? null : input.to;
    const added = stepsAt(input.place, casting).filter((step) => done.includes(step)), removed = neededSteps(casting).filter((step) => before.includes(step) && !done.includes(step));
    if (added.length && removed.length) throw new Error("Change one thing at a time.");
    if (toPlace === input.place && toWork === work) throw new Error("These pieces are already there.");
    if (toWork && !doneAt(toPlace).includes(toWork) && !stepsAt(toPlace, casting).includes(toWork)) throw new Error(`${name} does not need ${stepNames([toWork])} now.`);
    const changed = added.length ? added : removed;
    const entryId = await save(tx, user, added.length ? "WORK" : "WORK_START", { ...input, note: `${name} ${added.length ? "work done" : "moved"}` }, [
      { castingMasterId: casting.id, fromPlace: input.place, fromWork: work, toPlace, toWork, qty, reason: changed.join(",") || null },
    ]);
    const going = toWork && goingOn({ place: toPlace, work: toWork });
    const what = added.length ? `${stepNames(added)} done${toPlace === "STOCK" ? ", ready to assemble" : going ? `, ${stepNames([going])} started` : ""}`
      : removed.length ? `${stepNames(removed)} marked not done`
      : going ? `${stepNames([going])} started` : "moved to in stock";
    return { entryId, message: `${qty} ${name}: ${what}.` };
  });
}

/** Marks a step done, with any bad pieces. The good ones stay in that section, completed, until they are moved on. */
export async function doWorkAction(input: EntryInfo & {
  castingMasterId: string; place: Place; step: Step; work?: Step | null; goodQty: number;
  bad?: ({ qty: number; weightKg: number; reason?: string | null } & RejectTo) | null;
}): Promise<ShopResult> {
  return run(async (tx, user) => {
    const casting = await activeCasting(tx, input.castingMasterId);
    const goodQty = pieces(input.goodQty, "the pieces done", true);
    if (!goodQty && !input.bad) throw new Error("Enter how many pieces are done.");
    const fromWork = input.work ?? null;
    const going = goingOn({ place: input.place, work: fromWork });
    if (going && going !== input.step) throw new Error(`These pieces are in ${stepNames([going])}.`);
    const toPlace = nextPlace(input.place, input.step, casting);
    const toWork = toPlace === "STOCK" ? null : input.step;
    let entryId: string | undefined;
    if (goodQty) entryId = await save(tx, user, "WORK", { ...input, note: `${casting.castingItemName} work done` }, [{ castingMasterId: casting.id, fromPlace: input.place, fromWork, toPlace, toWork, qty: goodQty, reason: input.step }]);
    if (input.bad) {
      const rejectId = await saveReject(tx, user, input, { castingMasterId: casting.id, place: input.place, work: fromWork, ...input.bad });
      entryId ??= rejectId;
    }
    return { entryId, message: goodQty ? `${goodQty} ${casting.castingItemName}: ${stepNames([input.step])} done${toPlace === "STOCK" ? ", ready to assemble" : ""}.` : "Bad pieces saved." };
  });
}

export async function rejectCastingAction(input: EntryInfo & { castingMasterId: string; place: Place; work?: Step | null; qty: number; weightKg: number; reason?: string | null } & RejectTo): Promise<ShopResult> {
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

/** The move that brings a place to its count. */
const countMove = (item: Pick<Move, "castingMasterId" | "rawMaterialId">, place: Place, work: Step | null, change: number): Move =>
  ({ ...item, qty: Math.abs(change), ...(change > 0 ? { toPlace: place, toWork: work } : { fromPlace: place, fromWork: work }) });

/** Counts many castings at one place in a single entry. Pieces lying in a section are not part of it, and castings that already match are skipped. */
export async function countManyAction(input: EntryInfo & { place: Place; rows: { castingMasterId: string; counted: number }[] }): Promise<ShopResult> {
  return run(async (tx, user) => {
    if (!COUNT_PLACES.includes(input.place)) throw new Error("Choose where you counted.");
    const counts = new Map(input.rows.map((row) => [row.castingMasterId, pieces(row.counted, "each count", true)]));
    if (!counts.size) throw new Error("Enter at least one count.");
    if (counts.size > COUNT_MANY_MAX) throw new Error(`Save up to ${COUNT_MANY_MAX} castings at a time.`);
    const active = await tx.castingMaster.count({ where: { id: { in: [...counts.keys()] }, status: "ACTIVE", deletedAt: null } });
    if (active !== counts.size) throw new Error("A casting on this list was removed. Reload the page and try again.");
    const cells = await getCells(tx);
    const moves = [...counts].flatMap(([castingMasterId, counted]) => {
      const change = counted - (cells.get(castingMasterId)?.find((cell) => cell.place === input.place && !cell.work)?.qty ?? 0);
      return change ? [countMove({ castingMasterId }, input.place, null, change)] : [];
    });
    if (!moves.length) return { message: "The book already matches your counts." };
    const entryId = await save(tx, user, "COUNT", { ...input, note: "Castings counted" }, moves);
    return { entryId, message: `${counts.size} ${counts.size === 1 ? "casting" : "castings"} counted.` };
  });
}

/** Sets a place to what was physically counted. Pieces in a section have their own count, with `work`. */
export async function countAction(input: EntryInfo & { castingMasterId?: string | null; rawMaterialId?: string | null; place: Place; work?: Step | null; counted: number }): Promise<ShopResult> {
  return run(async (tx, user) => {
    if (!COUNT_PLACES.includes(input.place)) throw new Error("Choose where you counted.");
    let have: number, item: Pick<Move, "castingMasterId" | "rawMaterialId">, name: string;
    if (input.castingMasterId) {
      const casting = await activeCasting(tx, input.castingMasterId);
      pieces(input.counted, "the count", true);
      have = await piecesAt(tx, casting.id, input.place, input.work ?? null);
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
    const entryId = await save(tx, user, "COUNT", { ...input, note: `${name} counted` }, [countMove(item, input.place, input.work ?? null, change)]);
    return { entryId, message: `${name} set to ${num(input.counted)}.` };
  });
}

// ---------------------------------------------------------------- Assembly

type AssemblyInput = EntryInfo & { variantId: string; qty: number };

/**
 * Work can start when one casting is there for every piece. `only` lists the parts to take now; without it, every part that is ready goes.
 * The rest are taken when the pieces are finished.
 */
async function takeReadyParts(tx: Tx, input: AssemblyInput, qty: number, only?: string[]) {
  const needed = await takeParts(tx, input.variantId, qty, "ASSEMBLY");
  const chosen = only ? needed.filter((move) => only.includes((move.castingMasterId ?? move.rawMaterialId)!)) : needed;
  if (needed.length && !chosen.length) throw new Error("Tick at least one part to put into assembly.");
  const parts = await Promise.all(chosen.map(async (move) => {
    const balance = await tx.stockBalance.findFirst({ where: move.castingMasterId ? { castingMasterId: move.castingMasterId } : { rawMaterialId: move.rawMaterialId }, select: { qtyOnHand: true } });
    return { move, inStock: Math.max(0, Number(balance?.qtyOnHand ?? 0)) };
  }));
  const castings = parts.filter(({ move }) => move.castingMasterId);
  const main = [...(castings.length ? castings : parts)].sort((a, b) => b.inStock / b.move.qty - a.inStock / a.move.qty)[0];
  // Not enough of even the best part: taking it in full gives the usual "only 5 in stock" message.
  if (main && main.inStock < main.move.qty) return [main.move];
  return parts.map(({ move, inStock }) => ({ ...move, qty: kg(Math.min(move.qty, move.castingMasterId ? Math.floor(inStock) : inStock)) })).filter((move) => move.qty > 0);
}

/** Assembled in one go, without being started first. */
export async function assembleAction(input: AssemblyInput): Promise<ShopResult> {
  return run(async (tx, user) => {
    const qty = pieces(input.qty, "how many were assembled");
    const entryId = await save(tx, user, "ASSEMBLY", { ...input, qty, note: "Used in assembly" }, await takeParts(tx, input.variantId, qty, null));
    return { entryId, message: `${qty} assembled and ready to sell.` };
  });
}

/** Assembly can take days: the parts that are ready leave the shelf now, the product is ready when it is finished. */
export async function startAssemblyAction({ partIds, ...input }: AssemblyInput & { partIds?: string[] }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const qty = pieces(input.qty, "how many are being assembled");
    const entryId = await save(tx, user, "ASSEMBLY_START", { ...input, qty, note: "Taken for assembly" }, await takeReadyParts(tx, input, qty, Array.isArray(partIds) ? partIds : undefined));
    return { entryId, message: `${qty} now in assembly.` };
  });
}

/** Parts that got ready later join the pieces already in assembly. Never more than those pieces still need. */
export async function addToAssemblyAction(input: EntryInfo & { variantId: string; parts: { id: string; qty: number }[] }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const job = (await getInAssembly(tx, input.variantId)).get(input.variantId);
    if (!job) throw new Error("This product is not in assembly any more.");
    const needed = (await neededParts(tx, input.variantId)) ?? [];
    const wanted = new Map<string, number>();
    for (const { id, qty } of input.parts ?? []) {
      if (!Number.isFinite(qty) || qty < 0 || qty > MAX) throw new Error("Enter how many to add.");
      if (kg(qty) > 0) wanted.set(id, kg((wanted.get(id) ?? 0) + qty));
    }
    if (!wanted.size) throw new Error("Enter how many to add.");
    const moves: Move[] = [];
    for (const [id, qty] of wanted) {
      const part = needed.find((row) => (row.castingMasterId ?? row.rawMaterialId) === id);
      if (!part) throw new Error("This part is not on the product's parts list.");
      if (part.castingMasterId) pieces(qty, "the pieces to add");
      const held = job.parts.find((row) => (row.castingMasterId ?? row.rawMaterialId) === id)?.qty ?? 0;
      const missing = kg(part.perUnit * job.qty - held);
      if (qty > missing) throw new Error(missing > 0 ? `Only ${num(missing)} more needed for the ${job.qty} in assembly.` : "This part is already there for every piece.");
      moves.push({ rawMaterialId: part.rawMaterialId, castingMasterId: part.castingMasterId, fromPlace: "STOCK", toPlace: "ASSEMBLY", qty });
    }
    const entryId = await save(tx, user, "ASSEMBLY_ADD", { ...input, qty: null, note: "Added to assembly" }, moves);
    return { entryId, message: `${num(moves.reduce((sum, move) => sum + move.qty, 0))} added to assembly.` };
  });
}

export async function finishAssemblyAction(input: AssemblyInput): Promise<ShopResult> {
  return run(async (tx, user) => {
    const qty = pieces(input.qty, "how many are finished");
    return { entryId: await leaveAssembly(tx, user, { ...input, qty }, true), message: `${qty} finished and ready to sell.` };
  });
}

/** Started by mistake, or to be made as another product. */
export async function putBackAssemblyAction(input: AssemblyInput): Promise<ShopResult> {
  return run(async (tx, user) => {
    const qty = pieces(input.qty, "how many to put back");
    return { entryId: await leaveAssembly(tx, user, { ...input, qty }, false), message: `Parts for ${qty} are back in stock.` };
  });
}

// ---------------------------------------------------------------- Undo

export async function undoEntryAction(entryId: string): Promise<ShopResult> {
  return run(async (tx, user) => (await reopenReject(tx, user, entryId)) ?? undoEntry(tx, user, entryId));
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

export async function saveCastingSetupAction(input: { castingMasterId: string; needsMachining: boolean; needsDrilling: boolean; needsPainting: boolean; machiningLast: boolean; standardWeightKg: number | null; photoUrl: string | null; hindi: string }): Promise<ShopResult> {
  return run(async (tx, user) => {
    const casting = await activeCasting(tx, input.castingMasterId);
    const photoUrl = text(input.photoUrl, 500);
    if (photoUrl && !photoUrl.startsWith("https://")) throw new Error("Upload the photo again.");
    await tx.castingMaster.update({ where: { id: casting.id }, data: {
      needsMachining: Boolean(input.needsMachining), needsDrilling: Boolean(input.needsDrilling), needsPainting: Boolean(input.needsPainting), photoUrl, description: withMachiningLast(withHindi(casting, text(input.hindi, 120) ?? ""), Boolean(input.machiningLast && input.needsMachining)),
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
