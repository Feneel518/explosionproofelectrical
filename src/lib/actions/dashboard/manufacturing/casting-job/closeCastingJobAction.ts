"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/check/permissions";
import { withSerializableRetry } from "@/lib/prisma/withSerializableRetry";

export async function closeCastingJobAction(castingJobId: string, jalanKg: number) {
  const session = await requirePermission("production.write");

  if (!Number.isFinite(jalanKg) || jalanKg < 0) {
    return { ok: false as const, message: "Enter the confirmed jalan in kg." };
  }
  try {
    const result = await withSerializableRetry(async (tx) => {
      const lock = `casting-job:${castingJobId}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))`;
      const job = await tx.castingJob.findUnique({
        where: { id: castingJobId },
        select: { status: true, totalPendingWeightKg: true },
      });
      if (!job) return { ok: false as const, message: "Casting job not found." };
      if (job.status !== "IN_PROGRESS" && job.status !== "PARTIAL_RECEIVED") {
        return { ok: false as const, message: "Only in-progress casting jobs can be closed." };
      }
      const outstanding = Number(job.totalPendingWeightKg);
      if (Math.round(jalanKg * 1000) !== Math.round(outstanding * 1000)) {
        return { ok: false as const, message: `The confirmed jalan must match the ${outstanding.toFixed(3)} kg still outstanding. Post any remaining casting receipts first.` };
      }

      await tx.castingJob.update({
        where: { id: castingJobId },
        data: { status: "CLOSED", closedAt: new Date(), closedById: session.user.id, updatedById: session.user.id },
      });
      return { ok: true as const, message: "Casting job closed with confirmed jalan." };
    });
    if (!result.ok) return result;
  } catch {
    return { ok: false as const, message: "Could not close the casting job. Reload it and try again." };
  }

  revalidatePath("/dashboard/manufacturing/casting-jobs");
  revalidatePath(`/dashboard/manufacturing/casting-jobs/${castingJobId}`);

  return {
    ok: true as const,
    message: "Casting job closed with confirmed jalan.",
  };
}
