/** Shop floor rules with no database access, so screens and actions agree and can be tested. */

export type Place = "NEW" | "MACHINED" | "DRILLED" | "PAINT" | "STOCK" | "ASSEMBLY" | "PAINTED" | "MACHINED_PAINTED" | "DRILLED_PAINTED";
export type Step = "MACHINING" | "DRILLING" | "PAINTING";
/** What one worker does. Each worker sees and enters only this. */
export type Section = Step | "ASSEMBLY";
/** `machiningLast`: drilled and painted first. It only says what comes next; work can still be entered in any order. */
export type Needs = { needsMachining: boolean; needsDrilling: boolean; needsPainting: boolean; machiningLast?: boolean };
export type MakerKind = "FOUNDRY" | "DIE_HOLDER" | "VENDOR";
export type RateBasis = "KG" | "PIECE";

export const STEPS: Step[] = ["MACHINING", "DRILLING", "PAINTING"];
/** Machining, drilling or both are still to do. */
export const WORK_PLACES: Place[] = ["NEW", "MACHINED", "DRILLED", "PAINTED", "MACHINED_PAINTED", "DRILLED_PAINTED"];
export const FLOOR_PLACES: Place[] = [...WORK_PLACES, "PAINT"];
/** Places where pieces can be counted or rejected. Pieces in assembly belong to a product, so they are started, finished or put back instead. */
export const COUNT_PLACES: Place[] = [...FLOOR_PLACES, "STOCK"];
/** What can be wrong with a bad piece. Saved in English; the phones show it in Hindi too. */
export const REJECT_REASONS = ["Blow hole", "Crack", "Wrong size", "Broken in work", "Something else"] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];
/** The note on bad pieces a worker reported, until the office says where they go. */
export const REJECT_WAITING = "Waiting for the office";
/** The note once the office has said so. It tells these apart from bad pieces the office entered itself. */
export const REJECT_DECIDED = "Reported from the phone";
/** Castings counted in one entry. */
export const COUNT_MANY_MAX = 100;
export const STEP_LABEL: Record<Step, string> = { MACHINING: "Machining", DRILLING: "Drilling", PAINTING: "Painting" };
export const PLACE_LABEL: Record<Place, string> = {
  NEW: "New castings", MACHINED: "Machined, not drilled", DRILLED: "Drilled, not machined", PAINT: "Ready to paint", STOCK: "Ready to assemble", ASSEMBLY: "In assembly",
  PAINTED: "Painted, not machined or drilled", MACHINED_PAINTED: "Machined and painted, not drilled", DRILLED_PAINTED: "Drilled and painted, not machined",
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

type Done = { machined: boolean; drilled: boolean; painted?: boolean };

/** What is already done to the pieces at a place. */
export function doneAt(place: Place): Step[] {
  switch (place) {
    case "MACHINED": return ["MACHINING"];
    case "DRILLED": return ["DRILLING"];
    case "PAINT": return ["MACHINING", "DRILLING"];
    case "PAINTED": return ["PAINTING"];
    case "MACHINED_PAINTED": return ["MACHINING", "PAINTING"];
    case "DRILLED_PAINTED": return ["DRILLING", "PAINTING"];
    case "STOCK": case "ASSEMBLY": return STEPS;
    default: return [];
  }
}

/** "machining, drilling and painting" */
export function stepNames(steps: Step[]) {
  const names = steps.map((step) => STEP_LABEL[step].toLowerCase());
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? "";
}

/** The three steps in the order this casting usually goes through them. */
const inOrder = (needs: Needs): Step[] => (needs.machiningLast ? ["DRILLING", "PAINTING", "MACHINING"] : STEPS);

export const neededSteps = (needs: Needs): Step[] => inOrder(needs).filter((step) => ({ MACHINING: needs.needsMachining, DRILLING: needs.needsDrilling, PAINTING: needs.needsPainting })[step]);

/** The place that says exactly what is done. Work a casting does not need counts as done; once nothing is left it is ready. */
export function placeFor(needs: Needs, done: Done): Place {
  const machine = needs.needsMachining && !done.machined;
  const drill = needs.needsDrilling && !done.drilled;
  if (!machine && !drill) return needs.needsPainting && !done.painted ? "PAINT" : "STOCK";
  if (machine && drill) return done.painted ? "PAINTED" : "NEW";
  // One of the two left: the place says which one is already done.
  if (drill) return done.painted ? "MACHINED_PAINTED" : "MACHINED";
  return done.painted ? "DRILLED_PAINTED" : "DRILLED";
}

/** Work still to do at a place, in any order. */
export function stepsAt(place: Place, needs: Needs): Step[] {
  const left = inOrder(needs).filter((step) => !doneAt(place).includes(step));
  const needed = left.filter((step) => neededSteps(needs).includes(step));
  // Work switched off after the pieces got here: what is left can still be entered, so they never get stuck.
  return needed.length ? needed : left;
}

/** Where pieces go once a step is done. Steps can happen in any order. */
export function nextPlace(place: Place, step: Step, needs: Needs): Place {
  if (!stepsAt(place, needs).includes(step)) throw new Error(`${STEP_LABEL[step]} cannot be done on these pieces.`);
  const done = [...doneAt(place), step];
  return placeFor(needs, { machined: done.includes("MACHINING"), drilled: done.includes("DRILLING"), painted: done.includes("PAINTING") });
}

/** Pieces of one casting lying together: same work done, and in the same section, if any. */
export type Cell = { place: Place; work: Step | null; qty: number };
/** The step being worked on. Null when the pieces wait in stock, or stay in a section whose work is completed. */
export const goingOn = ({ place, work }: Omit<Cell, "qty">): Step | null => (work && !doneAt(place).includes(work) ? work : null);
export const cellKey = (castingId: string, cell: { place: Place; work: Step | null }) => `${castingId}:${cell.place}:${cell.work ?? ""}`;
export const cellLabel = ({ place, work }: { place: Place; work: Step | null }) => (!work ? PLACE_LABEL[place] : goingOn({ place, work }) ? `In ${stepNames([work])}` : `${PLACE_LABEL[place]} (kept in ${stepNames([work])})`);

/**
 * Pieces a worker can finish a step on, in the order they are used up: first those already in the section, then the ones
 * nobody is working on, most finished first. Pieces going on in another section are left alone.
 */
export function cellsFor(step: Step, needs: Needs, cells: Cell[]): (Cell & { mine: boolean })[] {
  return cells.filter((cell) => cell.qty > 0 && FLOOR_PLACES.includes(cell.place) && stepsAt(cell.place, needs).includes(step))
    .map((cell) => ({ ...cell, mine: goingOn(cell) === step })).filter((cell) => cell.mine || !goingOn(cell))
    .sort((a, b) => Number(b.mine) - Number(a.mine) || doneAt(b.place).length - doneAt(a.place).length);
}

/** Pieces of one casting that look the same to a worker: the same work is done, and they were either sent to the section or wait for anyone. */
export type PileOf = { place: Place; mine: boolean };
/**
 * `max` is the most that can be entered. Pieces waiting with the same work done can be added to the ones sent. `done` is the work already on them,
 * and `first` what this casting usually gets before this step.
 */
export type Pile = PileOf & { qty: number; max: number; done: Step[]; first: Step[] };

/** The cells one pile is taken from, in the order they are used up. Without a pile, all of them. */
export const pileCells = (step: Step, needs: Needs, cells: Cell[], pile?: PileOf) =>
  cellsFor(step, needs, cells).filter((cell) => !pile || (cell.place === pile.place && (pile.mine || !cell.mine)));

/** What a worker sees of one casting. Each pile is listed by itself, so drilled pieces are never mixed up with new ones. */
export function pilesFor(step: Step, needs: Needs, cells: Cell[]): Pile[] {
  const sum = (rows: Cell[]) => rows.reduce((all, row) => all + row.qty, 0);
  const rows = cellsFor(step, needs, cells);
  return [true, false].flatMap((mine) => [...new Set(rows.filter((row) => row.mine === mine).map((row) => row.place))].map((place) => ({
    place, mine, qty: sum(rows.filter((row) => row.place === place && row.mine === mine)), max: sum(pileCells(step, needs, cells, { place, mine })),
    done: neededSteps(needs).filter((row) => doneAt(place).includes(row)),
    first: needs.machiningLast && step === "MACHINING" ? stepsAt(place, needs).filter((row) => row !== step) : [],
  })));
}

/** Where pieces finished in a section can go next, with how many of them still need that work. */
export function sendOptions(pieces: { place: Place | null; qty: number }[], step: Step, needs: Needs): { to: Step; qty: number }[] {
  return inOrder(needs).flatMap((to) => {
    const qty = to === step ? 0 : pieces.reduce((sum, row) => sum + (row.place && FLOOR_PLACES.includes(row.place) && stepsAt(row.place, needs).includes(to) ? row.qty : 0), 0);
    return qty ? [{ to, qty }] : [];
  });
}

/** Spreads a number over the cells, in their order. */
export function takeFrom<T extends { qty: number }>(cells: T[], qty: number): T[] {
  let left = qty;
  return cells.flatMap((cell) => { const take = Math.min(cell.qty, left); left -= take; return take > 0 ? [{ ...cell, qty: take }] : []; });
}

/** Splits a weight or an amount by pieces. The last part takes the rounding, so the parts always add up. */
export function shareOut(total: number, qtys: number[], round: (value: number) => number): number[] {
  const all = qtys.reduce((sum, qty) => sum + qty, 0);
  let left = total;
  return qtys.map((qty, index) => { const part = index === qtys.length - 1 ? round(left) : round((total * qty) / all); left -= part; return part; });
}

/** The same pieces after some move from one group to another. An empty target takes them off the floor. */
export function moveCells(cells: Cell[], from: Omit<Cell, "qty">, to: Omit<Cell, "qty"> | null, qty: number): Cell[] {
  const same = (a: Omit<Cell, "qty">, b: Omit<Cell, "qty">) => a.place === b.place && a.work === b.work;
  const next = cells.map((cell) => (same(cell, from) ? { ...cell, qty: cell.qty - qty } : cell));
  if (to) {
    const found = next.findIndex((cell) => same(cell, to));
    if (found >= 0) next[found] = { ...next[found], qty: next[found].qty + qty };
    else next.push({ ...to, qty });
  }
  return next.filter((cell) => cell.qty !== 0);
}

/** Where pieces end up when exactly these steps are done. Unchanged work keeps its place, even if the casting's needs changed since. */
export function placeWith(place: Place, done: Step[], needs: Needs): Place {
  const before = doneAt(place);
  if (before.length === done.length && before.every((step) => done.includes(step))) return place;
  return placeFor(needs, { machined: done.includes("MACHINING"), drilled: done.includes("DRILLING"), painted: needs.needsPainting && done.includes("PAINTING") });
}

/** One way a group of pieces can move on the board: the work that is done afterwards, and the section they are in. */
export type Plan = { label: string; done: Step[]; work: Step | null; kind: "done" | "start" | "back" };

/** Marks a completed step as not done: to do it again in its section, or to wait in stock. */
export function undoPlans(cell: Omit<Cell, "qty">, step: Step): Plan[] {
  const done = doneAt(cell.place).filter((row) => row !== step);
  return [
    { label: `Not done, keep in ${stepNames([step])}`, done, work: step, kind: "start" },
    { label: "Not done, back to in stock", done, work: null, kind: "back" },
  ];
}

/** The choices for a drop. Empty when the pieces cannot go there. */
export function plansFor(needs: Needs, cell: Omit<Cell, "qty">, to: Step | "stock" | "ready"): Plan[] {
  const { place, work } = cell;
  const done = doneAt(place), left = stepsAt(place, needs), going = goingOn(cell);
  const name = (steps: Step[], rest: string) => { const text = `${stepNames(steps)} ${rest}`; return text[0].toUpperCase() + text.slice(1); };
  if (to === work) return [];
  if (to === "ready") return place === "STOCK" ? [] : [{ label: name(left, "done"), done: STEPS, work: null, kind: "done" }];
  if (to === "stock") {
    if (going) return [{ label: name([going], left.length > 1 ? "done" : "done, ready to assemble"), done: [...done, going], work: null, kind: "done" }, { label: "Not done, put back", done, work: null, kind: "back" }];
    if (work) return [{ label: name([work], "stays done"), done, work: null, kind: "done" }, { label: name([work], "not done"), done: done.filter((step) => step !== work), work: null, kind: "back" }];
    if (place !== "STOCK") return [];
    const steps = neededSteps(needs);
    return [...steps.map((step): Plan => ({ label: name([step], "not done"), done: done.filter((row) => row !== step), work: null, kind: "back" })), ...(steps.length > 1 ? [{ label: "No work done yet", done: [], work: null, kind: "back" } as Plan] : [])];
  }
  if (done.includes(to)) return neededSteps(needs).includes(to) ? [{ label: name([to], "not done, do it again"), done: done.filter((step) => step !== to), work: to, kind: "start" }] : [];
  if (!left.includes(to)) return [];
  if (!going) return [{ label: `Start ${stepNames([to])}`, done, work: to, kind: "start" }];
  return [{ label: name([going], `done, start ${stepNames([to])}`), done: [...done, going], work: to, kind: "done" }, { label: name([going], "not done, just move"), done, work: to, kind: "start" }];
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
