import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Prisma.TransactionClient | PrismaClient;

export type TrackingMode = "ALL" | "SELECTED";

export const CLEAR_STOCK_CONFIRMATION = "CLEAR STOCK";

/**
 * Inventory tracking rules
 * - ALL: every raw material and casting moves stock (original behaviour).
 * - SELECTED: only raw materials / castings marked `trackStock` move stock.
 *   GRNs, invoice BOM consumption, issues, returns and casting jobs simply skip
 *   untracked items; manual stock adjustments on them are refused.
 * Finished-product variants are always tracked.
 */
export async function getTrackingMode(db: Db): Promise<TrackingMode> {
  const settings = await db.inventorySetting.findUnique({
    where: { id: "default" },
    select: { trackingMode: true },
  });
  return settings?.trackingMode === "SELECTED" ? "SELECTED" : "ALL";
}

export async function isStockEntityTracked(
  db: Db,
  entity: { rawMaterialId?: string | null; castingMasterId?: string | null; productVariantId?: string | null },
  mode?: TrackingMode,
) {
  if (entity.productVariantId) return true;
  if ((mode ?? (await getTrackingMode(db))) === "ALL") return true;
  if (entity.rawMaterialId) {
    const row = await db.rawMaterial.findUnique({ where: { id: entity.rawMaterialId }, select: { trackStock: true } });
    return Boolean(row?.trackStock);
  }
  if (entity.castingMasterId) {
    const row = await db.castingMaster.findUnique({ where: { id: entity.castingMasterId }, select: { trackStock: true } });
    return Boolean(row?.trackStock);
  }
  return true;
}

/** Ids from the given lists that are NOT stock-tracked right now (always empty in ALL mode). */
export async function getUntrackedStockIds(
  db: Db,
  ids: { rawMaterialIds?: string[]; castingMasterIds?: string[] },
) {
  const result = { rawMaterialIds: new Set<string>(), castingMasterIds: new Set<string>() };
  if ((await getTrackingMode(db)) === "ALL") return result;

  const rawIds = Array.from(new Set(ids.rawMaterialIds ?? [])).filter(Boolean);
  const castingIds = Array.from(new Set(ids.castingMasterIds ?? [])).filter(Boolean);
  const [raws, castings] = await Promise.all([
    rawIds.length ? db.rawMaterial.findMany({ where: { id: { in: rawIds } }, select: { id: true, trackStock: true } }) : [],
    castingIds.length ? db.castingMaster.findMany({ where: { id: { in: castingIds } }, select: { id: true, trackStock: true } }) : [],
  ]);
  const trackedRaw = new Set(raws.filter((row) => row.trackStock).map((row) => row.id));
  const trackedCasting = new Set(castings.filter((row) => row.trackStock).map((row) => row.id));
  for (const id of rawIds) if (!trackedRaw.has(id)) result.rawMaterialIds.add(id);
  for (const id of castingIds) if (!trackedCasting.has(id)) result.castingMasterIds.add(id);
  return result;
}

/** Pure ledger balance (sum of IN minus OUT) for one stock entity. */
export async function getLedgerQty(
  db: Db,
  entity: { rawMaterialId?: string | null; castingMasterId?: string | null; productVariantId?: string | null },
) {
  const where = entity.rawMaterialId
    ? { rawMaterialId: entity.rawMaterialId }
    : entity.castingMasterId
      ? { castingMasterId: entity.castingMasterId }
      : { productVariantId: entity.productVariantId! };
  const agg = await db.stockLedger.aggregate({ where, _sum: { qtyIn: true, qtyOut: true } });
  return Number(agg._sum.qtyIn ?? 0) - Number(agg._sum.qtyOut ?? 0);
}
