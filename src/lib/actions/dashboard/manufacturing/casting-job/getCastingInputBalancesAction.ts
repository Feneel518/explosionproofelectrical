"use server";

import { requirePermission } from "@/lib/check/permissions";
import { getRawMaterialStockBalances } from "@/lib/helpers/inventory/getRawMaterialStockBalances";

export async function getCastingInputBalancesAction(rawMaterialIds: string[]) {
  await requirePermission("production.write");
  return getRawMaterialStockBalances(rawMaterialIds);
}
