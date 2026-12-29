"use server";

import { requirePermission } from "@/lib/check/permissions";
import { getRawMaterialStockBalances } from "@/lib/helpers/inventory/getRawMaterialStockBalances";

export async function getRawMaterialIssueBalancesAction(
  rawMaterialIds: string[],
) {
  await requirePermission("inventory.read");

  return { ok: true as const, balances: await getRawMaterialStockBalances(rawMaterialIds) };
}
