import "server-only";
import type { Prisma } from "@prisma/client";
import { catalogItemTitle } from "@/lib/products/catalogNames";
import { getTrackingMode } from "@/lib/helpers/inventory/stockTracking";
import { prisma } from "@/lib/prisma/db";
import { hindiName } from "./hindiName";
import { isMachiningLast } from "./workOrder";
import { canFinish, FLOOR_PLACES, kg, WORK_PLACES, type Cell, type HeldPart, type Place } from "./rules";

type Db = Prisma.TransactionClient | typeof prisma;
export type FloorPieces = Record<Place, number>;
export const emptyFloor = (): FloorPieces => ({ NEW: 0, MACHINED: 0, DRILLED: 0, PAINT: 0, STOCK: 0, ASSEMBLY: 0, PAINTED: 0, MACHINED_PAINTED: 0, DRILLED_PAINTED: 0 });

const BOOK_PLACES: Place[] = [...FLOOR_PLACES, "ASSEMBLY"];

function put(cells: Map<string, Cell[]>, id: string, cell: Cell) {
  const rows = cells.get(id) ?? [];
  const same = rows.find((row) => row.place === cell.place && row.work === cell.work);
  if (same) same.qty = kg(same.qty + cell.qty);
  else rows.push({ ...cell });
  cells.set(id, rows);
}

/** Pieces of each casting by place and by the work going on, counted from the shop book. Stock comes from the stock ledger. */
export async function getCells(db: Db = prisma, castingMasterId?: string): Promise<Map<string, Cell[]>> {
  const where: Prisma.ShopMoveWhereInput = { castingMasterId: castingMasterId ?? { not: null }, entry: { undoneAt: null } };
  const into = await db.shopMove.groupBy({ by: ["castingMasterId", "toPlace", "toWork"], where: { ...where, toPlace: { in: BOOK_PLACES } }, _sum: { qty: true } });
  const out = await db.shopMove.groupBy({ by: ["castingMasterId", "fromPlace", "fromWork"], where: { ...where, fromPlace: { in: BOOK_PLACES } }, _sum: { qty: true } });
  const stock = await db.stockBalance.findMany({ where: { castingMasterId: castingMasterId ?? { not: null } }, select: { castingMasterId: true, qtyOnHand: true } });
  const cells = new Map<string, Cell[]>();
  for (const row of into) put(cells, row.castingMasterId!, { place: row.toPlace!, work: row.toWork, qty: Number(row._sum.qty ?? 0) });
  for (const row of out) put(cells, row.castingMasterId!, { place: row.fromPlace!, work: row.fromWork, qty: -Number(row._sum.qty ?? 0) });
  for (const row of stock) put(cells, row.castingMasterId!, { place: "STOCK", work: null, qty: Number(row.qtyOnHand) });
  return cells;
}

/** Pieces at each place, whether or not work is going on. */
export async function getFloor(db: Db = prisma, castingMasterId?: string): Promise<Map<string, FloorPieces>> {
  const floor = new Map<string, FloorPieces>();
  for (const [id, cells] of await getCells(db, castingMasterId)) {
    const pieces = emptyFloor();
    for (const cell of cells) pieces[cell.place] += cell.qty;
    floor.set(id, pieces);
  }
  return floor;
}

export type InAssembly = { variantId: string; qty: number; since: string; parts: HeldPart[] };

/** Products started but not finished, with the parts taken for them. */
export async function getInAssembly(db: Db = prisma, variantId?: string): Promise<Map<string, InAssembly>> {
  const where: Prisma.ShopEntryWhereInput = { undoneAt: null, variantId: variantId ?? { not: null }, kind: { in: ["ASSEMBLY_START", "ASSEMBLY_ADD", "ASSEMBLY_DONE", "ASSEMBLY_BACK"] } };
  const totals = new Map<string, number>();
  for (const row of await db.shopEntry.groupBy({ by: ["variantId", "kind"], where, _sum: { qty: true } })) {
    totals.set(row.variantId!, (totals.get(row.variantId!) ?? 0) + (row.kind === "ASSEMBLY_START" ? 1 : -1) * (row._sum.qty ?? 0));
  }
  const open = [...totals].filter(([, qty]) => qty > 0).map(([id]) => id);
  if (!open.length) return new Map();
  const entries = await db.shopEntry.findMany({
    where: { ...where, variantId: { in: open } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: { variantId: true, kind: true, qty: true, date: true, moves: { select: { rawMaterialId: true, castingMasterId: true, fromPlace: true, toPlace: true, qty: true } } },
  });
  const result = new Map<string, InAssembly>();
  const held = new Map<string, Map<string, HeldPart>>();
  for (const entry of entries) {
    const id = entry.variantId!;
    const row = result.get(id) ?? { variantId: id, qty: 0, since: "", parts: [] };
    const parts = held.get(id) ?? new Map<string, HeldPart>();
    if (row.qty <= 0 && entry.kind === "ASSEMBLY_START") row.since = entry.date.toISOString();
    row.qty += (entry.kind === "ASSEMBLY_START" ? 1 : -1) * (entry.qty ?? 0);
    for (const { rawMaterialId, castingMasterId, fromPlace, toPlace, qty } of entry.moves) {
      const key = (rawMaterialId ?? castingMasterId)!;
      const part = parts.get(key) ?? { rawMaterialId, castingMasterId, qty: 0 };
      part.qty = kg(part.qty + (toPlace === "ASSEMBLY" ? Number(qty) : 0) - (fromPlace === "ASSEMBLY" ? Number(qty) : 0));
      parts.set(key, part);
    }
    result.set(id, row);
    held.set(id, parts);
  }
  for (const [id, row] of result) row.parts = [...held.get(id)!.values()].filter((part) => part.qty > 0);
  return result;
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
  id: string; name: string; hindi: string; photoUrl: string | null; standardWeightKg: number | null; usualWeightKg: number | null;
  needsMachining: boolean; needsDrilling: boolean; needsPainting: boolean; machiningLast: boolean;
  /** Products with this casting in their parts list. */
  usedIn: string[];
  /** What a search looks in: name in both languages, code, drawing number and products. */
  search: string;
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
      select: { id: true, castingItemName: true, photoUrl: true, standardWeightKg: true, needsMachining: true, needsDrilling: true, needsPainting: true, castingCode: true, drawingNumber: true, description: true,
        bomItems: { where: { bom: { isActive: true } }, select: { bom: { select: { variant: { select: { variant: true, displayName: true, product: { select: { name: true, displayName: true } } } } } } } } },
    }),
    getWeightHistory(),
  ]);
  return rows.map(({ castingItemName, standardWeightKg, castingCode, drawingNumber, description, bomItems, ...row }) => {
    const standard = standardWeightKg == null || Number(standardWeightKg) <= 0 ? null : Number(standardWeightKg);
    const usedIn = [...new Set(bomItems.map(({ bom: { variant } }) => catalogItemTitle(variant.product, variant)))].sort();
    const hindi = hindiName({ castingItemName, description });
    return { ...row, machiningLast: isMachiningLast(description), usedIn, hindi, search: [castingItemName, hindi, castingCode, drawingNumber, ...usedIn].filter(Boolean).join(" "), name: castingItemName, standardWeightKg: standard, usualWeightKg: standard ?? history.get(row.id)?.at(-1)?.perPiece ?? null };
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
export type Buildable = { bomId: string; variantId: string; title: string; photoUrl: string | null; finished: number; ordered: number; inAssembly: number; parts: BuildPart[] };

/** Every product with a parts list, with stock of each part and what customers are waiting for. */
export async function getBuildables(variantIds?: string[]): Promise<Buildable[]> {
  const [boms, floor, orders, mode, started] = await Promise.all([
    prisma.variantBom.findMany({
      where: { isActive: true, items: { some: {} }, ...(variantIds && { variantId: { in: variantIds } }) },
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
    getInAssembly(),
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
      finished: Number(variant.stockBalance?.qtyOnHand ?? 0), ordered: ordered.get(variantId) ?? 0, inAssembly: started.get(variantId)?.qty ?? 0, parts: [...parts.values()],
    };
  }).sort((a, b) => b.ordered - a.ordered || a.title.localeCompare(b.title));
}

/** `missing` parts are not on the table yet. They can be added as they get ready; whatever is still missing at the finish is taken from stock. */
export type JobPart = { key: string; id: string; type: "CASTING" | "RAW"; name: string; photoUrl: string | null; need: number; held: number; inStock: number; coming: number };
export type AssemblyJob = { variantId: string; title: string; photoUrl: string | null; qty: number; since: string; canFinish: number; parts: JobPart[]; missing: { id: string; name: string; qty: number; inStock: number; coming: number }[] };

/** What is on the assembly table, oldest first. */
export async function getAssemblyJobs(): Promise<AssemblyJob[]> {
  const open = await getInAssembly();
  if (!open.size) return [];
  const [products, variants] = await Promise.all([getBuildables([...open.keys()]), prisma.productVariant.findMany({
    where: { id: { in: [...open.keys()] } },
    select: { id: true, variant: true, displayName: true, product: { select: { name: true, displayName: true } }, images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } } },
  })]);
  return variants.map((row) => {
    const { qty, since, parts } = open.get(row.id)!;
    const needed = (products.find((product) => product.variantId === row.id)?.parts ?? []).filter((part) => part.counted)
      .map((part) => ({ ...part, held: parts.find((held) => (held.castingMasterId ?? held.rawMaterialId) === part.id)?.qty ?? 0 }));
    const missing = needed.map((part) => ({ id: part.id, name: part.name, qty: kg(part.perUnit * qty - part.held), inStock: Math.max(0, part.inStock), coming: part.coming })).filter((part) => part.qty > 0);
    return { variantId: row.id, title: catalogItemTitle(row.product, row), photoUrl: row.images[0]?.url ?? null, qty, since, missing, canFinish: canFinish(qty, needed),
      parts: needed.map(({ key, id, type, name, photoUrl, perUnit, held, inStock, coming }) => ({ key, id, type, name, photoUrl, need: kg(perUnit * qty), held, inStock: Math.max(0, inStock), coming })) };
  })
    .sort((a, b) => a.since.localeCompare(b.since) || a.title.localeCompare(b.title));
}

export type CastingPlacesRow = { id: string; name: string; work: number; paint: number; stock: number; assembly: number; total: number };

/** Every casting we hold and where it is, for the stock page. */
export async function getCastingPlaces(): Promise<CastingPlacesRow[]> {
  const floor = await getFloor();
  const held = [...floor].filter(([, pieces]) => Object.values(pieces).some((qty) => qty !== 0));
  if (!held.length) return [];
  const castings = await prisma.castingMaster.findMany({ where: { id: { in: held.map(([id]) => id) } }, orderBy: { castingItemName: "asc" }, select: { id: true, castingItemName: true } });
  return castings.map(({ id, castingItemName }) => {
    const pieces = floor.get(id)!;
    const work = WORK_PLACES.reduce((sum, place) => sum + pieces[place], 0);
    return { id, name: castingItemName, work, paint: pieces.PAINT, stock: pieces.STOCK, assembly: pieces.ASSEMBLY, total: work + pieces.PAINT + pieces.STOCK + pieces.ASSEMBLY };
  });
}
