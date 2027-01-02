import "server-only";
import { prisma } from "@/lib/prisma/db";
import { REJECT_WAITING } from "./rules";

const waiting = { kind: "REJECT" as const, notes: REJECT_WAITING, undoneAt: null };

/** Bad pieces reported by workers that the office has not decided about, oldest first. */
export const getWaitingRejects = () => prisma.shopEntry.findMany({
  where: waiting, orderBy: { createdAt: "asc" },
  select: { id: true, createdAt: true, workerName: true, moves: { orderBy: { sortOrder: "asc" }, select: { qty: true, reason: true, fromPlace: true, fromWork: true, castingMasterId: true, rawMaterial: { select: { companyItemName: true } } } } },
});
export const countWaitingRejects = () => prisma.shopEntry.count({ where: waiting });
