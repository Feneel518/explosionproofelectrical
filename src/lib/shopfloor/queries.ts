import "server-only";
import type { Prisma } from "@prisma/client";
import { catalogItemTitle } from "@/lib/products/catalogNames";
import { getTrackingMode } from "@/lib/helpers/inventory/stockTracking";
import { prisma } from "@/lib/prisma/db";
import { FLOOR_PLACES, kg, type Place } from "./rules";

type Db = Prisma.TransactionClient | typeof prisma;
export type FloorPieces = Record<Place, number>;
export const emptyFloor = (): FloorPieces => ({ NEW: 0, MACHINED: 0, DRILLED: 0, PAINT: 0, STOCK: 0 });

/** Pieces lying at each floor place, counted from the shop book. Stock comes from the stock ledger. */
export async function getFloor(db: Db = prisma, castingMasterId?: string): Promise<Map<string, FloorPieces>> {
  const where: Prisma.ShopMoveWhereInput = { castingMasterId: castingMasterId ?? { not: null }, entry: { undoneAt: null } };
  const into = await db.shopMove.groupBy({ by: ["castingMasterId", "toPlace"], where: { ...where, toPlace: { in: FLOOR_PLACES } }, _sum: { qty: true } });
  const out = await db.shopMove.groupBy({ by: ["castingMasterId", "fromPlace"], where: { ...where, fromPlace: { in: FLOOR_PLACES } }, _sum: { qty: true } });
  const stock = await db.stockBalance.findMany({ where: { castingMasterId: castingMasterId ?? { not: null } }, select: { castingMasterId: true, qtyOnHand: true } });
  const floor = new Map<string, FloorPieces>();
  const at = (id: string) => floor.get(id) ?? floor.set(id, emptyFloor()).get(id)!;
  for (const row of into) at(row.castingMasterId!)[row.toPlace!] += Number(row._sum.qty ?? 0);
  for (const row of out) at(row.castingMasterId!)[row.fromPlace!] -= Number(row._sum.qty ?? 0);
  for (const row of stock) at(row.castingMasterId!).STOCK = Number(row.qtyOnHand);
  return floor;
}

/** Metal each maker is holding, after jalan and the castings he has given back. */
export async function getMakerBalances(db: Db = prisma) {
  const rows = await db.shopMove.findMany({
    where: { accountKg: { not: 0 }, entry: { undoneAt: null, makerId: { not: null } } },
    select: { accountKg: true, entry: { select: { makerId: true } } },
  });
  const balances = new Map<string, number>();
  for (const row of rows) balances.set(row.entry.makerId!, kg((balances.get(row.entry.makerId!) ?? 0) + Number(row.accountKg)));
  return balances;
}

export type CastingInfo = {
  id: string; name: string; photoUrl: string | null; standardWeightKg: number | null; usualWeightKg: number | null;
  needsMachining: boolean; needsDrilling: boolean; needsPainting: boolean;
};

/** Average weight per piece from recent receipts, newest last. */
export async function getWeightHistory(db: Db = prisma, castingMasterId?: string) {
  const rows = await db.shopMove.findMany({
    where: { castingMasterId: castingMasterId ?? { not: null }, qty: { gt: 0 }, weightKg: { gt: 0 }, entry: { kind: "CASTINGS_IN", undoneAt: null } },
    orderBy: [{ entry: { date: "desc" } }, { entry: { createdAt: "desc" } }], take: 2000,
    select: { castingMasterId: true, qty: true, weightKg: true, entry: { select: { date: true, maker: { select: { name: true } } } } },
  });
  const history = new Map<string, { date: string; perPiece: number; maker: string }[]>();
  for (const row of rows) {
    const list = history.get(row.castingMasterId!) ?? history.set(row.castingMasterId!, []).get(row.castingMasterId!)!;
    if (list.length < 12) list.unshift({ date: row.entry.date.toISOString(), perPiece: kg(Number(row.weightKg) / Number(row.qty)), maker: row.entry.maker?.name ?? "" });
  }
  return history;
}

export async function getCastings(): Promise<CastingInfo[]> {
  const [rows, history] = await Promise.all([
    prisma.castingMaster.findMany({
      where: { status: "ACTIVE", deletedAt: null }, orderBy: { castingItemName: "asc" },
      select: { id: true, castingItemName: true, photoUrl: true, standardWeightKg: true, needsMachining: true, needsDrilling: true, needsPainting: true },
    }),
    getWeightHistory(),
  ]);
  return rows.map(({ castingItemName, standardWeightKg, ...row }) => {
    const standard = standardWeightKg == null || Number(standardWeightKg) <= 0 ? null : Number(standardWeightKg);
    return { ...row, name: castingItemName, standardWeightKg: standard, usualWeightKg: standard ?? history.get(row.id)?.at(-1)?.perPiece ?? null };
  });
}

export type Metal = { id: string; name: string; inStock: number; jalanPercent: number; tolerancePercent: number | null };

export async function getMetals(): Promise<Metal[]> {
  const rows = await prisma.rawMaterial.findMany({
    where: { jalanPercent: { not: null }, status: "ACTIVE", deletedAt: null }, orderBy: { companyItemName: "asc" },
    select: { id: true, companyItemName: true, jalanPercent: true, weightTolerancePercent: true, stockBalance: { select: { qtyOnHand: true } } },
  });
  return rows.map((row) => ({
    id: row.id, name: row.companyItemName, inStock: Number(row.stockBalance?.qtyOnHand ?? 0), jalanPercent: Number(row.jalanPercent),
    tolerancePercent: row.weightTolerancePercent == null ? null : Number(row.weightTolerancePercent),
  }));
}

/** The rate and terms each maker last had for each casting, to fill the next receipt. */
export async function getLastTerms(db: Db = prisma, where: { makerId?: string; castingMasterId?: string } = {}) {
  const rows = await db.shopMove.findMany({
    where: { castingMasterId: where.castingMasterId ?? { not: null }, entry: { kind: "CASTINGS_IN", undoneAt: null, makerId: where.makerId ?? { not: null } } },
    orderBy: [{ entry: { date: "desc" } }, { entry: { createdAt: "desc" } }], take: 2000,
    select: { castingMasterId: true, ownMaterial: true, rateBasis: true, rate: true, materialRatePerKg: true, entry: { select: { makerId: true } } },
  });
  const terms = new Map<string, { ownMaterial: boolean; rateBasis: "KG" | "PIECE"; rate: number; materialRatePerKg: number }>();
  for (const row of rows) {
    const key = `${row.entry.makerId}:${row.castingMasterId}`;
    if (!terms.has(key)) terms.set(key, { ownMaterial: row.ownMaterial, rateBasis: row.rateBasis ?? "KG", rate: Number(row.rate ?? 0), materialRatePerKg: Number(row.materialRatePerKg ?? 0) });
  }
  return terms;
}

export type BuildPart = { key: string; type: "CASTING" | "RAW"; id: string; name: string; unit: string; photoUrl: string | null; perUnit: number; inStock: number; coming: number; counted: boolean };
export type Buildable = { bomId: string; variantId: string; title: string; photoUrl: string | null; finished: number; ordered: number; parts: BuildPart[] };

/** Every product with a parts list, with stock of each part and what customers are waiting for. */
export async function getBuildables(): Promise<Buildable[]> {
  const [boms, floor, orders, mode] = await Promise.all([
    prisma.variantBom.findMany({
      where: { isActive: true, items: { some: {} } },
      select: {
        id: true, variantId: true,
        variant: { select: {
          variant: true, displayName: true, stockBalance: { select: { qtyOnHand: true } }, product: { select: { name: true, displayName: true } },
          images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
        } },
        items: { orderBy: { sortOrder: "asc" }, select: {
          rawMaterialId: true, castingMasterId: true, qtyPerUnit: true,
          rawMaterial: { select: { companyItemName: true, unit: true, trackStock: true, stockBalance: { select: { qtyOnHand: true } } } },
          castingMaster: { select: { castingItemName: true, unit: true, photoUrl: true, trackStock: true } },
        } },
      },
    }),
    getFloor(),
    prisma.salesOrderItem.groupBy({
      by: ["variantId"], _sum: { pendingQty: true },
      where: { variantId: { not: null }, pendingQty: { gt: 0 }, salesOrder: { deletedAt: null, status: { notIn: ["DRAFT", "CANCELLED", "COMPLETED"] } } },
    }),
    getTrackingMode(prisma),
  ]);
  const ordered = new Map(orders.map((row) => [row.variantId, row._sum.pendingQty ?? 0]));
  return boms.map(({ id: bomId, variantId, variant, items }) => {
    const parts = new Map<string, BuildPart>();
    for (const item of items) {
      const id = item.castingMasterId ?? item.rawMaterialId;
      if (!id) continue;
      const key = `${item.castingMasterId ? "C" : "R"}:${id}`;
      const existing = parts.get(key);
      if (existing) { existing.perUnit = kg(existing.perUnit + Number(item.qtyPerUnit)); continue; }
      const pieces = floor.get(id) ?? emptyFloor();
      const perUnit = Number(item.qtyPerUnit), counted = mode === "ALL" || Boolean((item.castingMaster ?? item.rawMaterial)?.trackStock);
      parts.set(key, item.castingMaster
        ? { key, type: "CASTING", id, name: item.castingMaster.castingItemName, unit: item.castingMaster.unit, photoUrl: item.castingMaster.photoUrl, perUnit, counted, inStock: pieces.STOCK, coming: FLOOR_PLACES.reduce((sum, place) => sum + pieces[place], 0) }
        : { key, type: "RAW", id, name: item.rawMaterial?.companyItemName ?? "Part", unit: item.rawMaterial?.unit ?? "Nos", photoUrl: null, perUnit, counted, inStock: Number(item.rawMaterial?.stockBalance?.qtyOnHand ?? 0), coming: 0 });
    }
    return {
      bomId, variantId, title: catalogItemTitle(variant.product, variant), photoUrl: variant.images[0]?.url ?? null,
      finished: Number(variant.stockBalance?.qtyOnHand ?? 0), ordered: ordered.get(variantId) ?? 0, parts: [...parts.values()],
    };
  }).sort((a, b) => b.ordered - a.ordered || a.title.localeCompare(b.title));
}
