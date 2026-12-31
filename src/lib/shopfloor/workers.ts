import "server-only";
import { prisma } from "@/lib/prisma/db";

/** Names used lately, offered while typing. */
export async function getShopWorkers() {
  const rows = await prisma.shopEntry.findMany({ where: { workerName: { not: null } }, distinct: ["workerName"], orderBy: { createdAt: "desc" }, take: 50, select: { workerName: true } });
  return rows.map((row) => row.workerName!);
}
