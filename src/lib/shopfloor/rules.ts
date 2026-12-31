/** Shop floor rules with no database access, so screens and actions agree and can be tested. */

export type Place = "NEW" | "MACHINED" | "DRILLED" | "PAINT" | "STOCK" | "ASSEMBLY";
export type Step = "MACHINING" | "DRILLING" | "PAINTING";
export type Needs = { needsMachining: boolean; needsDrilling: boolean; needsPainting: boolean };
export type MakerKind = "FOUNDRY" | "DIE_HOLDER" | "VENDOR";
export type RateBasis = "KG" | "PIECE";

export const FLOOR_PLACES: Place[] = ["NEW", "MACHINED", "DRILLED", "PAINT"];
/** Places where pieces can be counted or rejected. Pieces in assembly belong to a product, so they are started, finished or put back instead. */
export const COUNT_PLACES: Place[] = [...FLOOR_PLACES, "STOCK"];
export const STEP_LABEL: Record<Step, string> = { MACHINING: "Machining", DRILLING: "Drilling", PAINTING: "Painting" };
export const PLACE_LABEL: Record<Place, string> = {
  NEW: "New castings", MACHINED: "Machined, not drilled", DRILLED: "Drilled, not machined", PAINT: "Ready to paint", STOCK: "In stock", ASSEMBLY: "In assembly",
};
export const MAKER_LABEL: Record<MakerKind, string> = { FOUNDRY: "Foundry", DIE_HOLDER: "Die holder", VENDOR: "Outside vendor" };

/** A casting more than this far from its usual weight is pointed out. */
export const WEIGHT_ALERT_PERCENT = 5;
export const DEFAULT_JALAN = { ingot: 3, scrap: 5 };
export const DEFAULT_BILL_TOLERANCE = 1;

export const kg = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;
export const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Metal the maker owes us in castings, after what burns away while melting. */
export function afterJalan(weightKg: number, jalanPercent: number) {
  const burnt = kg((weightKg * jalanPercent) / 100);
  return { burnt, usable: kg(weightKg - burnt) };
}

/** The first place a casting has work waiting, given what is already done. */
export function placeFor(needs: Needs, done: { machined: boolean; drilled: boolean }): Place {
  const machine = needs.needsMachining && !done.machined;
  const drill = needs.needsDrilling && !done.drilled;
  if (machine && drill) return "NEW";
  // One of the two left: the place says which one is already done.
  if (drill) return "MACHINED";
  if (machine) return "DRILLED";
  return needs.needsPainting ? "PAINT" : "STOCK";
}

export function stepsAt(place: Place): Step[] {
  switch (place) {
    case "NEW": return ["MACHINING", "DRILLING"];
    case "MACHINED": return ["DRILLING"];
    case "DRILLED": return ["MACHINING"];
    case "PAINT": return ["PAINTING"];
    default: return [];
  }
}

/** Where pieces go once a step is done. Machining and drilling can happen in either order. */
export function nextPlace(place: Place, step: Step, needs: Needs): Place {
  if (!stepsAt(place).includes(step)) throw new Error(`${STEP_LABEL[step]} cannot be done on these pieces.`);
  if (step === "PAINTING") return "STOCK";
  return placeFor(needs, { machined: step === "MACHINING" || place === "MACHINED", drilled: step === "DRILLING" || place === "DRILLED" });
}

export function weightChange(actualPerPiece: number, usualPerPiece: number | null | undefined) {
  if (!usualPerPiece || usualPerPiece <= 0 || actualPerPiece <= 0) return null;
  const percent = Math.round(((actualPerPiece - usualPerPiece) / usualPerPiece) * 1000) / 10;
  return { percent, alert: Math.abs(percent) > WEIGHT_ALERT_PERCENT };
}

/** Compares our weight with the supplier's bill. */
export function billCheck(ourQty: number, billQty: number | null | undefined, tolerancePercent: number) {
  if (!billQty || billQty <= 0) return null;
  const difference = kg(ourQty - billQty);
  const percent = Math.round((difference / billQty) * 10000) / 100;
  return { difference, percent, within: Math.abs((difference / billQty) * 100) <= tolerancePercent + 1e-9 };
}

export type CastingTerms = { ownMaterial: boolean; rateBasis: RateBasis; rate: number; materialRatePerKg: number };

/** What we owe for accepted castings: his work, plus his metal when he used his own. */
export function castingAmount(qty: number, weightKg: number, terms: CastingTerms) {
  const work = money((terms.rateBasis === "KG" ? weightKg : qty) * terms.rate);
  const material = terms.ownMaterial ? money(weightKg * terms.materialRatePerKg) : 0;
  return { work, material, total: money(work + material) };
}

/** How many finished products the parts in stock can make. Null when none of the parts are counted, so nothing limits it. */
export function canMake(all: { perUnit: number; inStock: number; counted?: boolean }[]): number | null {
  if (!all.length) return 0;
  const parts = all.filter((part) => part.counted !== false && part.perUnit > 0);
  if (!parts.length) return null;
  return Math.max(0, Math.min(...parts.map((part) => Math.floor(part.inStock / part.perUnit + 1e-9))));
}

export type HeldPart = { rawMaterialId: string | null; castingMasterId: string | null; qty: number };

/** The parts that leave assembly with some of the pieces. The last pieces take whatever is left. */
export function partsFor(held: HeldPart[], inAssembly: number, qty: number): HeldPart[] {
  if (qty > inAssembly) throw new Error(`Only ${inAssembly} in assembly.`);
  return held.map((part) => {
    const share = (part.qty * qty) / inAssembly;
    return { ...part, qty: qty === inAssembly ? part.qty : part.castingMasterId ? Math.round(share) : kg(share) };
  }).filter((part) => part.qty > 0);
}

/** Work can start before the full set is ready: the casting with the most pieces decides how many. Null when nothing is counted. */
export function canStart(all: { type: "CASTING" | "RAW"; perUnit: number; inStock: number; counted?: boolean }[]): number | null {
  if (!all.length) return 0;
  const parts = all.filter((part) => part.counted !== false && part.perUnit > 0);
  if (!parts.length) return null;
  const castings = parts.filter((part) => part.type === "CASTING");
  return Math.max(0, ...(castings.length ? castings : parts).map((part) => Math.floor(part.inStock / part.perUnit + 1e-9)));
}

/** How many started pieces have every part, on the table or in stock. */
export function canFinish(qty: number, parts: { perUnit: number; held: number; inStock: number }[]) {
  return Math.max(0, Math.min(qty, ...parts.filter((part) => part.perUnit > 0 && part.held < kg(part.perUnit * qty)).map((part) => Math.floor((part.held + Math.max(0, part.inStock)) / part.perUnit + 1e-9))));
}

export type NeededPart = { rawMaterialId: string | null; castingMasterId: string | null; perUnit: number };

/**
 * What moves when started pieces are finished or put back. Parts that were ready at the start are on the table.
 * Parts that were short then are taken from stock at the finish. Putting back keeps what the other pieces still need.
 */
export function partsLeaving(held: HeldPart[], needed: NeededPart[], inAssembly: number, qty: number, finished: boolean): { table: HeldPart[]; stock: HeldPart[] } {
  const idOf = (part: { rawMaterialId: string | null; castingMasterId: string | null }) => part.castingMasterId ?? part.rawMaterialId;
  const short = needed.filter((part) => (held.find((row) => idOf(row) === idOf(part))?.qty ?? 0) < kg(part.perUnit * inAssembly));
  const table = partsFor(held.filter((row) => !short.some((part) => idOf(part) === idOf(row))), inAssembly, qty);
  const stock: HeldPart[] = [];
  for (const { perUnit, rawMaterialId, castingMasterId } of short) {
    const have = held.find((row) => idOf(row) === (castingMasterId ?? rawMaterialId))?.qty ?? 0;
    const want = kg(perUnit * qty);
    const out = finished ? Math.min(have, want) : Math.max(0, kg(have - perUnit * (inAssembly - qty)));
    if (out > 0) table.push({ rawMaterialId, castingMasterId, qty: out });
    if (finished && want > out) stock.push({ rawMaterialId, castingMasterId, qty: kg(want - out) });
  }
  return { table, stock };
}
