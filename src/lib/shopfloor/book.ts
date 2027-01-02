import type { Prisma } from "@prisma/client";
import { catalogItemTitle } from "@/lib/products/catalogNames";
import { fmt, fmtKg } from "./format";
import { cellLabel, goingOn, REJECT_WAITING, stepNames, type Step } from "./rules";

export const entryInclude = {
  maker: { select: { name: true } },
  variant: { select: { variant: true, displayName: true, product: { select: { name: true, displayName: true } } } },
  moves: { orderBy: { sortOrder: "asc" }, include: { rawMaterial: { select: { companyItemName: true } }, castingMaster: { select: { castingItemName: true } } } },
} satisfies Prisma.ShopEntryInclude;
export type BookEntry = Prisma.ShopEntryGetPayload<{ include: typeof entryInclude }>;

/** One plain sentence for what an entry did. */
export function describeEntry(entry: BookEntry): { title: string; detail: string } {
  const [move] = entry.moves;
  const casting = move?.castingMaster?.castingItemName ?? "Casting";
  const metal = move?.rawMaterial?.companyItemName ?? "Metal";
  const who = entry.maker?.name ?? "";
  // Work can be taken from several places at once.
  const qty = entry.moves.reduce((sum, row) => sum + (entry.kind === "WORK" || (entry.kind === "REJECT" && row.castingMasterId) || row === move ? Number(row.qty) : 0), 0);
  const product = `${entry.qty} ${entry.variant ? catalogItemTitle(entry.variant.product, entry.variant) : "products"}`;
  const more = [entry.workerName, entry.billNo && `Bill ${entry.billNo}`, entry.notes].filter(Boolean).join(" · ");
  const text = (title: string, ...detail: (string | null | undefined | false)[]) => ({ title, detail: [...detail, more].filter(Boolean).join(" · ") });
  const upper = (value: string) => value[0].toUpperCase() + value.slice(1);
  // The steps an entry completed or took back, and the one it started.
  const steps = entry.kind === "WORK" || entry.kind === "WORK_START" ? ((move.reason?.split(",") ?? []) as Step[]) : [];
  const going = move?.toPlace && goingOn({ place: move.toPlace, work: move.toWork });
  switch (entry.kind) {
    case "METAL_GIVEN": return text(`${fmtKg(qty)} ${metal} given to ${who}`, `${Number(move.jalanPercent)}% jalan`);
    case "METAL_RETURNED": return text(`${fmtKg(qty)} ${metal} came back from ${who}`);
    case "BALANCE_SET": return text(`${who} balance changed by ${Number(move.accountKg) > 0 ? "+" : ""}${fmtKg(Number(move.accountKg))}`);
    case "CASTINGS_IN": return text(`Castings from ${who}`, entry.moves.map((row) => `${fmt(Number(row.qty))} ${row.castingMaster?.castingItemName}${row.weightKg ? ` (${fmtKg(Number(row.weightKg))})` : ""}${row.rejectedQty ? `, ${row.rejectedQty} bad sent back` : ""}`).join("; "));
    case "WORK": return text(upper(`${steps.length ? stepNames(steps) : "work"} done: ${fmt(qty)} ${casting}`), going && upper(`${stepNames([going])} started`));
    case "WORK_START": return steps.length ? text(upper(`${stepNames(steps)} marked not done: ${fmt(qty)} ${casting}`))
      : text(going ? upper(`${stepNames([going])} started: ${fmt(qty)} ${casting}`) : `Taken back from ${stepNames(move.fromWork ? [move.fromWork] : [])}: ${fmt(qty)} ${casting}`);
    case "REJECT": return move.castingMasterId
      ? text(`${fmt(qty)} bad ${casting} ${who ? `sent back to ${who}` : entry.notes === REJECT_WAITING ? "reported" : "spoiled in shop"}`, move.fromPlace && `from ${cellLabel({ place: move.fromPlace, work: move.fromWork })}`, move.reason)
      : text(`${fmt(qty)} damaged ${metal}`, move.reason);
    case "ASSEMBLY": return text(`Assembled ${product}`);
    case "ASSEMBLY_START": return text(`Started assembling ${product}`);
    case "ASSEMBLY_ADD": return text(`Parts added to ${entry.variant ? catalogItemTitle(entry.variant.product, entry.variant) : "assembly"}`, entry.moves.map((row) => `${fmt(Number(row.qty))} ${row.castingMaster?.castingItemName ?? row.rawMaterial?.companyItemName}`).join("; "));
    case "ASSEMBLY_DONE": return text(`Finished assembling ${product}`);
    case "ASSEMBLY_BACK": return text(`Put back from assembly: ${product}`);
    case "COUNT": if (new Set(entry.moves.map((row) => row.castingMasterId ?? row.rawMaterialId)).size > 1) return text(`${new Set(entry.moves.map((row) => row.castingMasterId)).size} castings counted, ${cellLabel({ place: (move.toPlace ?? move.fromPlace)!, work: null })}`, entry.moves.map((row) => `${row.toPlace ? "+" : "−"}${fmt(Number(row.qty))} ${row.castingMaster?.castingItemName}`).join("; "));
      return text(`${move.castingMasterId ? casting : metal} counted`, `${move.toPlace ? "+" : "−"}${fmt(qty)} at ${cellLabel({ place: (move.toPlace ?? move.fromPlace)!, work: move.toWork ?? move.fromWork })}`);
  }
}
