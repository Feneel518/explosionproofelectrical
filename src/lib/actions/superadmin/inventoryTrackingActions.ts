"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProductOwner } from "@/lib/check/requireProductOwner";
import { fail } from "@/lib/helpers/actionHelpers/ActionResult";
import { lockStockEntity } from "@/lib/helpers/inventory/lockStockEntity";
import { CLEAR_STOCK_CONFIRMATION, getLedgerQty } from "@/lib/helpers/inventory/stockTracking";
import { prisma } from "@/lib/prisma/db";

const LONG_TX = { maxWait: 20_000, timeout: 120_000, isolationLevel: "Serializable" } as const;

function revalidateInventory() {
  for (const path of [
    "/superadmin",
    "/dashboard/inventory/stock",
    "/dashboard/inventory/movements",
    "/dashboard/inventory/go-live",
    "/dashboard/raw-materials",
    "/dashboard/manufacturing/planning",
  ]) revalidatePath(path);
}

export async function setInventoryTrackingModeAction(mode: "ALL" | "SELECTED") {
  await requireProductOwner();
  const parsed = z.enum(["ALL", "SELECTED"]).safeParse(mode);
  if (!parsed.success) return fail("Invalid tracking mode.");

  await prisma.inventorySetting.upsert({
    where: { id: "default" },
    create: { id: "default", trackingMode: parsed.data },
    update: { trackingMode: parsed.data },
  });
  revalidateInventory();
  return {
    ok: true as const,
    message: parsed.data === "ALL"
      ? "All raw materials and castings are now stock-tracked."
      : "Only the materials you start tracking will move stock.",
  };
}

/**
 * Zeroes every stock balance (raw materials, castings, finished variants) by posting
 * offsetting STOCK-RESET ledger rows, so any later ledger-based recompute (GRN edits,
 * invoice reopen) still lands on zero. History is kept; nothing is deleted.
 * Also untracks everything and switches to SELECTED (limited) tracking.
 */
export async function clearAllStockAction(confirmation: string) {
  const session = await requireProductOwner();
  if ((confirmation ?? "").trim().toUpperCase() !== CLEAR_STOCK_CONFIRMATION) {
    return fail(`Type ${CLEAR_STOCK_CONFIRMATION} to confirm.`);
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const referenceId = `stock-reset-${now.getTime()}`;
      const groups = await tx.stockLedger.groupBy({
        by: ["rawMaterialId", "castingMasterId", "productVariantId"],
        _sum: { qtyIn: true, qtyOut: true },
      });

      const rows = groups
        .map((group) => ({ ...group, net: Number(group._sum.qtyIn ?? 0) - Number(group._sum.qtyOut ?? 0) }))
        .filter((group) => Math.abs(group.net) > 0.0005 && (group.rawMaterialId || group.castingMasterId || group.productVariantId));

      for (const row of rows) await lockStockEntity(tx, row);

      if (rows.length) {
        await tx.stockLedger.createMany({
          data: rows.map((row) => ({
            movementDate: now,
            movementType: row.net > 0 ? ("ADJUST_OUT" as const) : ("ADJUST_IN" as const),
            referenceType: "MANUAL_ADJUSTMENT" as const,
            referenceId,
            referenceNo: "STOCK-RESET",
            rawMaterialId: row.rawMaterialId,
            castingMasterId: row.castingMasterId,
            productVariantId: row.productVariantId,
            qtyIn: row.net < 0 ? Math.abs(row.net) : 0,
            qtyOut: row.net > 0 ? row.net : 0,
            balanceAfter: 0,
            actorName: session.user.email || null,
            remarks: "Stock cleared to start limited inventory tracking",
            createdById: session.user.id,
          })),
        });
      }

      const balances = await tx.stockBalance.updateMany({
        data: { qtyOnHand: 0, qtyReserved: 0, qtyAvailable: 0, lastMovementAt: now },
      });
      // openingStockQty = 0 makes every recompute formula ledger-only, which now sums to 0.
      await tx.rawMaterial.updateMany({
        data: {
          openingStockQty: 0,
          trackStock: false,
          stockTrackingStartedAt: null,
          inventoryActivatedAt: null,
          inventoryActivationSource: null,
        },
      });
      await tx.castingMaster.updateMany({
        data: { openingStockQty: 0, trackStock: false, stockTrackingStartedAt: null },
      });
      await tx.inventorySetting.upsert({
        where: { id: "default" },
        create: { id: "default", trackingMode: "SELECTED", stockResetAt: now },
        update: { trackingMode: "SELECTED", stockResetAt: now },
      });

      return { adjusted: rows.length, balances: balances.count };
    }, LONG_TX);

    revalidateInventory();
    return {
      ok: true as const,
      message: `Stock cleared (${result.balances} balances set to 0, ${result.adjusted} reset entries posted). Limited tracking is on — start tracking materials one by one.`,
    };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Failed to clear stock.");
  }
}

const StartSchema = z.object({
  kind: z.enum(["RAW", "CASTING"]),
  id: z.uuid(),
  countedQty: z.coerce.number().min(0).max(1_000_000_000),
});

/**
 * Starts stock tracking for one material with a physical count (0 if nothing in hand).
 * Writes an OPENING-STOCK ledger row that brings the ledger to exactly the counted qty.
 */
export async function startStockTrackingAction(input: { kind: "RAW" | "CASTING"; id: string; countedQty: number }) {
  const session = await requireProductOwner();
  const parsed = StartSchema.safeParse(input);
  if (!parsed.success) return fail("Enter a valid counted quantity (0 or more).");
  const { kind, id } = parsed.data;
  const target = kind === "CASTING"
    ? Math.trunc(parsed.data.countedQty)
    : Number(parsed.data.countedQty.toFixed(3));
  if (kind === "CASTING" && target !== parsed.data.countedQty) return fail("Casting quantity must be a whole number.");

  const entity = kind === "RAW" ? { rawMaterialId: id } : { castingMasterId: id };

  try {
    const name = await prisma.$transaction(async (tx) => {
      const material = kind === "RAW"
        ? await tx.rawMaterial.findFirst({ where: { id, deletedAt: null }, select: { companyItemName: true } })
        : await tx.castingMaster.findFirst({ where: { id, deletedAt: null }, select: { castingItemName: true } });
      if (!material) throw new Error("Material not found.");
      const label = "companyItemName" in material ? material.companyItemName : material.castingItemName;

      await lockStockEntity(tx, entity);
      const now = new Date();
      const ledgerQty = await getLedgerQty(tx, entity);
      const delta = Number((target - ledgerQty).toFixed(3));

      // Always written (even for a zero delta) so recompute helpers treat the ledger as the full truth.
      await tx.stockLedger.create({
        data: {
          movementDate: now,
          movementType: delta >= 0 ? "ADJUST_IN" : "ADJUST_OUT",
          referenceType: "MANUAL_ADJUSTMENT",
          referenceId: id,
          referenceNo: "OPENING-STOCK",
          ...entity,
          qtyIn: delta > 0 ? delta : 0,
          qtyOut: delta < 0 ? Math.abs(delta) : 0,
          balanceAfter: target,
          actorName: session.user.email || null,
          remarks: `Stock tracking started for ${label} with physical count ${target}`,
          createdById: session.user.id,
        },
      });

      const balance = await tx.stockBalance.findFirst({ where: entity, select: { id: true, qtyReserved: true } });
      const reserved = Number(balance?.qtyReserved ?? 0);
      if (balance) {
        await tx.stockBalance.update({
          where: { id: balance.id },
          data: { qtyOnHand: target, qtyAvailable: target - reserved, lastMovementAt: now },
        });
      } else {
        await tx.stockBalance.create({
          data: { ...entity, qtyOnHand: target, qtyReserved: 0, qtyAvailable: target, lastMovementAt: now },
        });
      }

      if (kind === "RAW") {
        await tx.rawMaterial.update({
          where: { id },
          data: {
            trackStock: true,
            stockTrackingStartedAt: now,
            openingStockQty: target,
            openingStockAt: now,
            inventoryActivatedAt: now,
            inventoryActivationSource: "OPENING_COUNT",
            updatedById: session.user.id,
          },
        });
      } else {
        await tx.castingMaster.update({
          where: { id },
          data: { trackStock: true, stockTrackingStartedAt: now, openingStockQty: target, openingStockAt: now },
        });
      }
      return label;
    }, LONG_TX);

    revalidateInventory();
    return { ok: true as const, message: `Tracking started for ${name} at ${target}.` };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Failed to start tracking.");
  }
}

export async function stopStockTrackingAction(input: { kind: "RAW" | "CASTING"; id: string }) {
  await requireProductOwner();
  const parsed = z.object({ kind: z.enum(["RAW", "CASTING"]), id: z.uuid() }).safeParse(input);
  if (!parsed.success) return fail("Invalid material.");

  if (parsed.data.kind === "RAW") {
    await prisma.rawMaterial.update({ where: { id: parsed.data.id }, data: { trackStock: false, stockTrackingStartedAt: null } });
  } else {
    await prisma.castingMaster.update({ where: { id: parsed.data.id }, data: { trackStock: false, stockTrackingStartedAt: null } });
  }
  revalidateInventory();
  return { ok: true as const, message: "Tracking stopped. Its documents will no longer move stock." };
}
