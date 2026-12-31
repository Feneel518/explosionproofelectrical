"use server";

import { requirePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";

/** Another product's parts, to start a similar parts list from. */
export async function getPartsToCopyAction(variantId: string) {
  await requirePermission("production.read");
  const bom = await prisma.variantBom.findUnique({
    where: { variantId },
    select: { items: { orderBy: { sortOrder: "asc" }, select: {
      componentType: true, rawMaterialId: true, castingMasterId: true, qtyPerUnit: true, remarks: true,
      rawMaterial: { select: { companyItemName: true, unit: true } }, castingMaster: { select: { castingItemName: true, unit: true } },
    } } },
  });
  return (bom?.items ?? []).map(({ rawMaterial, castingMaster, remarks, ...item }) => ({
    ...item, qtyPerUnit: Number(item.qtyPerUnit), remarks: remarks ?? "", componentTitle: rawMaterial?.companyItemName ?? castingMaster?.castingItemName ?? "", unit: rawMaterial?.unit ?? castingMaster?.unit ?? null,
  }));
}
