"use server";

import { leaveAssembly, runShop, save, takeParts, undoEntry, type ShopResult, type Tx, type User } from "@/lib/shopfloor/ledger";
import { getCells } from "@/lib/shopfloor/queries";
import { cellsFor, nextPlace, takeFrom, type Step } from "@/lib/shopfloor/rules";
import { getWorker, type ShopWorker } from "@/lib/shopfloor/workerAccess";
import { ownToday } from "@/lib/shopfloor/workerWork";

// Messages are shown on the workers' phones, so they are in Hindi and English.
const SIGNED_OUT = "ऑफिस से नया लिंक लो। / Ask the office for a new link.";
const WRONG = "यह नहीं हो सकता। ऑफिस को बताओ। / This is not possible. Tell the office.";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function asWorker(work: (tx: Tx, user: User, worker: ShopWorker) => Promise<{ message: string; entryId?: string }>): Promise<ShopResult> {
  const worker = await getWorker();
  if (!worker) return { ok: false, message: SIGNED_OUT };
  const result = await runShop({ id: worker.id, name: worker.name }, (tx, user) => work(tx, user, worker));
  // Messages made for the office are English only.
  return result.ok || /[\u0900-\u097F]/.test(result.message) ? result : { ok: false, message: `नहीं हुआ। ऑफिस को बताओ। / Not done. Tell the office. ${result.message}` };
}

type Info = { id: string; workerName: string };

async function finishStep(tx: Tx, user: User, info: Info, step: Step, castingMasterId: string, qty: number) {
  const casting = await tx.castingMaster.findUnique({ where: { id: castingMasterId } });
  if (!casting || casting.deletedAt || casting.status !== "ACTIVE") throw new Error(WRONG);
  const cells = cellsFor(step, casting, (await getCells(tx, casting.id)).get(casting.id) ?? []);
  const have = cells.reduce((sum, cell) => sum + cell.qty, 0);
  if (qty > have) throw new Error(`अब सिर्फ ${have} बचे हैं। / Only ${have} left now.`);
  return save(tx, user, "WORK", { ...info, note: `${casting.castingItemName} work done` }, takeFrom(cells, qty).map((cell) => {
    const toPlace = nextPlace(cell.place, step, casting);
    return { castingMasterId: casting.id, fromPlace: cell.place, fromWork: cell.work, toPlace, toWork: toPlace === "STOCK" ? null : step, qty: cell.qty, reason: step };
  }));
}

/** Saves and tells how many are in the book. "50 done", from a worker's phone. `id` is made once per entry, so pressing again after a lost connection never counts twice. */
export async function reportDoneAction({ id, key, qty }: { id: string; key: string; qty: number }): Promise<ShopResult> {
  return asWorker(async (tx, user, worker) => {
    if (!UUID.test(id) || typeof key !== "string" || !Number.isInteger(qty) || qty < 1 || qty > 100_000) throw new Error(WRONG);
    const sent = await tx.shopEntry.findUnique({ where: { id }, select: { createdById: true, qty: true, moves: { select: { qty: true } } } });
    if (sent && sent.createdById !== worker.id) throw new Error(WRONG);
    // The first press was saved after all: say what it saved, even if another number was typed since.
    if (sent) return { message: String(sent.qty ?? sent.moves.reduce((sum, move) => sum + Number(move.qty), 0)), entryId: id };
    const info = { id, workerName: worker.name };
    if (worker.section !== "ASSEMBLY") return { message: String(qty), entryId: await finishStep(tx, user, info, worker.section, key, qty) };
    const [kind, variantId] = key.split(":");
    if (!variantId || (kind !== "job" && kind !== "new")) throw new Error(WRONG);
    return { message: String(qty), entryId: kind === "job" ? await leaveAssembly(tx, user, { ...info, variantId, qty }, true)
      : await save(tx, user, "ASSEMBLY", { ...info, variantId, qty, note: "Used in assembly" }, await takeParts(tx, variantId, qty, null)) };
  });
}

/** Takes back the worker's own entry from today. */
export async function takeBackAction(entryId: string): Promise<ShopResult> {
  return asWorker(async (tx, user, worker) => {
    if (typeof entryId !== "string" || !(await tx.shopEntry.count({ where: { ...ownToday(worker.id), id: entryId } }))) throw new Error(WRONG);
    return undoEntry(tx, user, entryId);
  });
}
