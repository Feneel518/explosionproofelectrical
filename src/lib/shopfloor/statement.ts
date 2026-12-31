import { castingAmount, kg, money, type RateBasis } from "./rules";

type N = { toString(): string } | number | null;
type StatementEntry = {
  kind: string; date: Date; undoneAt: Date | null;
  moves: { castingMasterId: string | null; castingMaster: { castingItemName: string } | null; qty: N; weightKg: N; accountKg: N; ownMaterial: boolean; rateBasis: RateBasis | null; rate: N; materialRatePerKg: N; amount: N }[];
};
export type BillLine = { key: string; name: string; rejected: boolean; rateBasis: RateBasis; rate: number; qty: number; weightKg: number; work: number; material: number; amount: number };

/** One maker's metal account and bill for a period. Undone entries are left out. */
export function makerStatement(entries: StatementEntry[], start: Date, end: Date) {
  const sum = { opening: 0, given: 0, jalan: 0, returned: 0, received: 0, rejected: 0, adjusted: 0, balance: 0, total: 0 };
  const lines = new Map<string, BillLine>();
  for (const entry of entries) {
    if (entry.undoneAt) continue;
    for (const move of entry.moves) {
      const account = Number(move.accountKg ?? 0), weightKg = Number(move.weightKg ?? 0);
      sum.balance += account;
      if (entry.date < start) sum.opening += account;
      if (entry.date < start || entry.date >= end) continue;
      if (entry.kind === "METAL_GIVEN") { sum.given += weightKg; sum.jalan += weightKg - account; }
      else if (entry.kind === "METAL_RETURNED") { sum.returned += weightKg; sum.jalan -= weightKg + account; }
      else if (entry.kind === "CASTINGS_IN") sum.received -= account;
      else if (entry.kind === "REJECT") sum.rejected += account;
      else sum.adjusted += account;

      const rejected = entry.kind === "REJECT";
      if (!move.castingMasterId || !Number(move.qty) || (entry.kind !== "CASTINGS_IN" && !rejected)) continue;
      const rateBasis = move.rateBasis ?? "KG", rate = Number(move.rate ?? 0), materialRatePerKg = Number(move.materialRatePerKg ?? 0);
      const key = [move.castingMasterId, rejected, rateBasis, rate, move.ownMaterial, materialRatePerKg].join(":");
      const line = lines.get(key) ?? { key, name: move.castingMaster?.castingItemName ?? "Casting", rejected, rateBasis, rate, qty: 0, weightKg: 0, work: 0, material: 0, amount: 0 };
      const { work, material } = castingAmount(Number(move.qty), weightKg, { ownMaterial: move.ownMaterial, rateBasis, rate, materialRatePerKg });
      const sign = rejected ? -1 : 1;
      line.qty += Number(move.qty); line.weightKg = kg(line.weightKg + weightKg);
      line.work = money(line.work + sign * work); line.material = money(line.material + sign * material); line.amount = money(line.amount + Number(move.amount ?? 0));
      sum.total += Number(move.amount ?? 0);
      lines.set(key, line);
    }
  }
  const closing = sum.opening + sum.given - sum.jalan - sum.returned - sum.received + sum.rejected + sum.adjusted;
  return {
    opening: kg(sum.opening), given: kg(sum.given), jalan: kg(sum.jalan), returned: kg(sum.returned), received: kg(sum.received), rejected: kg(sum.rejected),
    adjusted: kg(sum.adjusted), closing: kg(closing), balance: kg(sum.balance), total: money(sum.total),
    lines: [...lines.values()].sort((a, b) => Number(a.rejected) - Number(b.rejected) || a.name.localeCompare(b.name)),
  };
}
