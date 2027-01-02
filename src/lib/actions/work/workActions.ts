"use server";

import { checkAvailable, leaveAssembly, neededParts, runShop, save, takeParts, undoEntry, type Move, type ShopResult, type Tx, type User } from "@/lib/shopfloor/ledger";
import { getCells } from "@/lib/shopfloor/queries";
import { FLOOR_PLACES, nextPlace, pileCells, REJECT_REASONS, REJECT_WAITING, sendOptions, STEPS, stepsAt, takeFrom, type PileOf, type Step } from "@/lib/shopfloor/rules";
import { getWorker, type ShopWorker } from "@/lib/shopfloor/workerAccess";
import { ownToday } from "@/lib/shopfloor/workerWork";
import { withOrder } from "@/lib/shopfloor/workOrder";

// Messages are shown on the workers' phones, so they are in Hindi and English.
const SIGNED_OUT = "ऑफिस से नया लिंक लो। / Ask the office for a new link.";
const WRONG = "यह नहीं हो सकता। ऑफिस को बताओ। / This is not possible. Tell the office.";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function asWorker(work: (tx: Tx, user: User, worker: ShopWorker) => Promise<{ message: string; entryId?: string; next?: { to: Step; qty: number }[] }>): Promise<ShopResult> {
  const worker = await getWorker();
  if (!worker) return { ok: false, message: SIGNED_OUT };
  const result = await runShop({ id: worker.id, name: worker.name }, (tx, user) => work(tx, user, worker));
  // Messages made for the office are English only.
  return result.ok || /[\u0900-\u097F]/.test(result.message) ? result : { ok: false, message: `नहीं हुआ। ऑफिस को बताओ। / Not done. Tell the office. ${result.message}` };
}

type Info = { id: string; workerName: string };

/** The pile an item on the phone stands for: "casting:place:mine". A phone that was open before piles were listed sends only the casting. */
async function findPile(tx: Tx, step: Step, key: string) {
  const [id, at, whose] = key.split(":"), place = FLOOR_PLACES.find((row) => row === at);
  const row = await tx.castingMaster.findUnique({ where: { id } });
  if (!row || row.deletedAt || row.status !== "ACTIVE" || (at !== undefined && (!place || (whose !== "mine" && whose !== "more")))) throw new Error(WRONG);
  const casting = withOrder(row), pile: PileOf | undefined = place && { place, mine: whose === "mine" };
  const cells = pileCells(step, casting, (await getCells(tx, id)).get(id) ?? [], pile);
  return { casting, cells, have: cells.reduce((sum, cell) => sum + cell.qty, 0) };
}

async function finishStep(tx: Tx, user: User, info: Info, step: Step, key: string, qty: number) {
  const { casting, cells, have } = await findPile(tx, step, key);
  if (qty > have) throw new Error(`अब सिर्फ ${have} बचे हैं। / Only ${have} left now.`);
  const moves = takeFrom(cells, qty).map((cell) => {
    const toPlace = nextPlace(cell.place, step, casting);
    return { castingMasterId: casting.id, fromPlace: cell.place, fromWork: cell.work, toPlace, toWork: toPlace === "STOCK" ? null : step, qty: cell.qty, reason: step };
  });
  const entryId = await save(tx, user, "WORK", { ...info, note: `${casting.castingItemName} work done` }, moves);
  return { message: String(qty), entryId, next: sendOptions(moves.map((move) => ({ place: move.toPlace, qty: move.qty })), step, casting) };
}

/** Saves and tells how many are in the book. "50 done", from a worker's phone. `id` is made once per entry, so pressing again after a lost connection never counts twice. */
export async function reportDoneAction({ id, key, qty }: { id: string; key: string; qty: number }): Promise<ShopResult> {
  return asWorker(async (tx, user, worker) => {
    if (!UUID.test(id) || typeof key !== "string" || !Number.isInteger(qty) || qty < 1 || qty > 100_000) throw new Error(WRONG);
    const sent = await tx.shopEntry.findUnique({ where: { id }, select: { createdById: true, qty: true, moves: { select: { qty: true, toPlace: true, castingMaster: true } } } });
    if (sent && sent.createdById !== worker.id) throw new Error(WRONG);
    // The first press was saved after all: say what it saved, even if another number was typed since.
    if (sent) {
      const casting = sent.moves[0]?.castingMaster;
      return { message: String(sent.qty ?? sent.moves.reduce((sum, move) => sum + Number(move.qty), 0)), entryId: id,
        next: casting && worker.section !== "ASSEMBLY" ? sendOptions(sent.moves.map((move) => ({ place: move.toPlace, qty: Number(move.qty) })), worker.section, withOrder(casting)) : [] };
    }
    const info = { id, workerName: worker.name };
    if (worker.section !== "ASSEMBLY") return finishStep(tx, user, info, worker.section, key, qty);
    const [kind, variantId] = key.split(":");
    if (!variantId || (kind !== "job" && kind !== "new")) throw new Error(WRONG);
    return { message: String(qty), entryId: kind === "job" ? await leaveAssembly(tx, user, { ...info, variantId, qty }, true)
      : await save(tx, user, "ASSEMBLY", { ...info, variantId, qty, note: "Used in assembly" }, await takeParts(tx, variantId, qty, null)) };
  });
}

/**
 * Bad pieces found by a worker. They leave the floor at once and wait for the office to say where they go, because that changes the
 * foundry's bill or the scrap. In assembly the worker says which part of the product is bad: it comes from stock, like its replacement.
 */
export async function reportBadAction({ id, key, part, qty, reason }: { id: string; key: string; part?: string; qty: number; reason: string }): Promise<ShopResult> {
  return asWorker(async (tx, user, worker) => {
    if (!UUID.test(id) || typeof key !== "string" || !Number.isInteger(qty) || qty < 1 || qty > 100_000 || !REJECT_REASONS.some((row) => row === reason)) throw new Error(WRONG);
    const sent = await tx.shopEntry.findUnique({ where: { id }, select: { createdById: true, kind: true, moves: { select: { qty: true } } } });
    if (sent && (sent.createdById !== worker.id || sent.kind !== "REJECT")) throw new Error(WRONG);
    if (sent) return { message: String(sent.moves.reduce((sum, move) => sum + Number(move.qty), 0)), entryId: id };
    const onlyLeft = (have: number) => new Error(`अब सिर्फ ${have} बचे हैं। / Only ${have} left now.`);
    let name: string, moves: Move[];
    if (worker.section === "ASSEMBLY") {
      const [type, partId] = typeof part === "string" ? part.split(":") : [], variantId = key.split(":")[1];
      const isPart = variantId && partId && (await neededParts(tx, variantId))?.some((row) => (type === "C" ? row.castingMasterId : row.rawMaterialId) === partId);
      if (!isPart) throw new Error(WRONG);
      const item = type === "C" ? { castingMasterId: partId } : { rawMaterialId: partId };
      const have = Math.max(0, Math.floor(Number((await tx.stockBalance.findUnique({ where: type === "C" ? { castingMasterId: partId } : { rawMaterialId: partId }, select: { qtyOnHand: true } }))?.qtyOnHand ?? 0)));
      if (qty > have) throw onlyLeft(have);
      name = type === "C" ? (await tx.castingMaster.findUniqueOrThrow({ where: { id: partId } })).castingItemName : (await tx.rawMaterial.findUniqueOrThrow({ where: { id: partId } })).companyItemName;
      moves = [{ ...item, fromPlace: "STOCK", qty, reason }];
    } else {
      const { casting, cells, have } = await findPile(tx, worker.section, key);
      if (qty > have) throw onlyLeft(have);
      name = casting.castingItemName;
      moves = takeFrom(cells, qty).map((cell) => ({ castingMasterId: casting.id, fromPlace: cell.place, fromWork: cell.work, qty: cell.qty, reason }));
    }
    return { message: String(qty), entryId: await save(tx, user, "REJECT", { id, workerName: worker.name, notes: REJECT_WAITING, note: `${name} reported bad` }, moves) };
  });
}

/**
 * Sends the pieces of the worker's own entry to another section, or keeps them in theirs. It changes where that entry put them,
 * so there is still one entry, and one undo takes back both the work and the sending.
 */
export async function sendOnAction(entryId: string, to: Step): Promise<ShopResult> {
  return asWorker(async (tx, _user, { id, section }) => {
    if (section === "ASSEMBLY" || !STEPS.includes(to) || typeof entryId !== "string") throw new Error(WRONG);
    const entry = await tx.shopEntry.findFirst({ where: { ...ownToday(id), id: entryId, kind: "WORK" }, include: { moves: { include: { castingMaster: true } } } });
    const fits = entry?.moves.filter((move) => move.castingMaster && move.toPlace && FLOOR_PLACES.includes(move.toPlace) && (to === section || stepsAt(move.toPlace, move.castingMaster).includes(to))) ?? [];
    if (!fits.length) throw new Error(WRONG);
    // Pressed twice, or already there: nothing to change.
    const moves = fits.filter((move) => move.toWork !== to);
    await checkAvailable(tx, moves.map((move) => ({ castingMasterId: move.castingMasterId, fromPlace: move.toPlace, fromWork: move.toWork, qty: Number(move.qty) })))
      .catch((error) => { throw "code" in error ? error : new Error("ये पीस आगे जा चुके हैं। / These pieces have already moved on."); });
    await tx.shopMove.updateMany({ where: { id: { in: moves.map((move) => move.id) } }, data: { toWork: to } });
    return { message: String(fits.reduce((sum, move) => sum + Number(move.qty), 0)) };
  });
}

/** Takes back the worker's own entry from today. Bad pieces only until the office has decided about them. */
export async function takeBackAction(entryId: string): Promise<ShopResult> {
  return asWorker(async (tx, user, worker) => {
    if (typeof entryId !== "string" || !(await tx.shopEntry.count({ where: { ...ownToday(worker.id), id: entryId, OR: [{ kind: { not: "REJECT" } }, { notes: REJECT_WAITING }] } }))) throw new Error(WRONG);
    return undoEntry(tx, user, entryId);
  });
}
