"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";

export async function setProductSerialTrackingAction(productId: string, enabled: boolean) {
  await requirePermission("production.write");

  if (!productId || typeof enabled !== "boolean") {
    return { ok: false as const, message: "Select a product and tracking status." };
  }

  const { count } = await prisma.product.updateMany({
    where: { id: productId, deletedAt: null, status: "ACTIVE" },
    data: { serialTrackingEnabled: enabled },
  });

  if (!count) return { ok: false as const, message: "Active product not found." };

  revalidatePath("/dashboard/serial");
  return { ok: true as const };
}
