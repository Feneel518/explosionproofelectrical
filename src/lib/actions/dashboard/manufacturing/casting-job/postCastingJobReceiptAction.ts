"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/check/permissions";
import { formatFinancialDocumentNumber } from "@/lib/helpers/globalHelpers/financialYear";
import { postStockMovement } from "@/lib/helpers/inventory/postStockMovement";
import { assertPayrollPeriodOpen } from "@/lib/contractors/periodLock";
import { withSerializableRetry } from "@/lib/prisma/withSerializableRetry";
import { prisma } from "@/lib/prisma/db";

function toDecimal3(value: unknown, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Number(n.toFixed(3));
}

function toDateOrNull(value?: string | null) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function trimOrNull(value?: string | null) {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export async function postCastingJobReceiptAction({
  castingJobId,
  receivedAt,
  receivedByName,
  remarks,
  items,
}: {
  castingJobId: string;
  receivedAt?: string | null;
  receivedByName?: string | null;
  remarks?: string | null;
  items: Array<{
    castingJobItemId: string;
    outputCastingId: string | null;
    receivedQty: number;
    receivedWeightKg: number;
    ratePerKg: number;
  }>;
}) {
  const session = await requirePermission("production.write");

  const job = await prisma.castingJob.findUnique({
    where: { id: castingJobId },
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          inputTitle: true,
          outputCastingId: true,
          outputTitle: true,
          issuedQty: true,
          issuedWeightKg: true,
          receivedQty: true,
          receivedWeightKg: true,
        },
      },
    },
  });

  if (!job) {
    return { ok: false as const, message: "Casting job not found." };
  }

  if (job.status !== "IN_PROGRESS" && job.status !== "PARTIAL_RECEIVED") {
    return {
      ok: false as const,
      message: "Receipts can only be posted for in-progress casting jobs.",
    };
  }
  if (!job.workerId && !(job.workerType === "JOB_WORK" && job.supplierId)) {
    return { ok: false as const, message: "This job has no linked casting worker or job-work supplier." };
  }

  const cleanItems = (items ?? [])
    .map((item) => ({
      castingJobItemId: item.castingJobItemId,
      outputCastingId: trimOrNull(item.outputCastingId),
      receivedQty: Number(item.receivedQty ?? 0),
      receivedWeightKg: Math.max(0, toDecimal3(item.receivedWeightKg, 0)),
      ratePerKg: Number(item.ratePerKg ?? 0),
    }))
    .filter((item) => item.receivedQty !== 0 || item.receivedWeightKg !== 0);

  if (!cleanItems.length) {
    return { ok: false as const, message: "Enter at least one receipt row." };
  }

  const jobItemsById = new Map(job.items.map((item) => [item.id, item]));

  const outputIds = Array.from(
    new Set(
      cleanItems
        .map((entry) => {
          const jobItem = jobItemsById.get(entry.castingJobItemId);
          return jobItem?.outputCastingId ?? entry.outputCastingId;
        })
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const outputCastings = await prisma.castingMaster.findMany({
    where: { id: { in: outputIds }, status: "ACTIVE", deletedAt: null },
    select: { id: true, castingItemName: true, unit: true },
  });
  const outputCastingById = new Map(outputCastings.map((casting) => [casting.id, casting]));

  const resolvedItems: Array<
    (typeof cleanItems)[number] & {
      outputCasting: { id: string; castingItemName: string; unit: string };
    }
  > = [];

  for (const entry of cleanItems) {
    const jobItem = jobItemsById.get(entry.castingJobItemId);
    if (!jobItem) {
      return { ok: false as const, message: "Invalid casting receipt item." };
    }
    if (!Number.isInteger(entry.receivedQty) || entry.receivedQty <= 0 || entry.receivedQty > 2_147_483_647 || entry.receivedWeightKg <= 0) {
      return { ok: false as const, message: "Enter a whole number of accepted castings and their actual weight on each receipt line." };
    }

    if (
      jobItem.outputCastingId &&
      entry.outputCastingId &&
      jobItem.outputCastingId !== entry.outputCastingId
    ) {
      return {
        ok: false as const,
        message: `The casting type for ${jobItem.inputTitle ?? "this row"} cannot be changed after the first receipt.`,
      };
    }

    const outputCastingId = jobItem.outputCastingId ?? entry.outputCastingId;
    const outputCasting = outputCastingId
      ? outputCastingById.get(outputCastingId)
      : null;
    if (!outputCasting) {
      return {
        ok: false as const,
        message: "Select an active output casting for every receipt row.",
      };
    }
    if (!Number.isFinite(entry.ratePerKg) || entry.ratePerKg < 0 || (job.workerId && entry.ratePerKg < 0.01)) {
      return {
        ok: false as const,
        message: job.workerId ? "Enter a positive rate per kg for every worker receipt row." : "Enter a valid nonnegative rate per kg.",
      };
    }

    const nextWeight = toDecimal3(Number(jobItem.receivedWeightKg || 0) + entry.receivedWeightKg);

    if (nextWeight > Number(jobItem.issuedWeightKg || 0)) {
      return {
        ok: false as const,
        message: `Received weight cannot exceed issued weight for ${outputCasting.castingItemName}.`,
      };
    }

    resolvedItems.push({ ...entry, ratePerKg: Number(entry.ratePerKg.toFixed(2)), outputCasting });
  }

  const receiptDate = toDateOrNull(receivedAt) ?? new Date();
  if (job.issueDate && Math.floor(+receiptDate / 60_000) < Math.floor(+job.issueDate / 60_000)) {
    return { ok: false as const, message: "The receipt date cannot be before the issue date." };
  }
  const referenceNo = formatFinancialDocumentNumber(job.jobFy, job.jobNo);

  try {
    await withSerializableRetry(async (tx) => {
      const lock = `casting-job:${castingJobId}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))`;
      const latestJob = await tx.castingJob.findUnique({ where: { id: castingJobId }, include: { items: true } });
      if (!latestJob || !["IN_PROGRESS", "PARTIAL_RECEIVED"].includes(latestJob.status)) throw new Error("This casting job is no longer open for receipts.");
      const jobItemsById = new Map(latestJob.items.map(item => [item.id, item]));
      if (new Set(resolvedItems.map(item => item.castingJobItemId)).size !== resolvedItems.length) throw new Error("A casting job item may only appear once per receipt.");
      if (latestJob.workerId) await assertPayrollPeriodOpen(tx, latestJob.workerId, receiptDate);
      const latestReceipt = await tx.castingJobReceipt.findFirst({
        where: { castingJobId: job.id },
        orderBy: { receiptNo: "desc" },
        select: { receiptNo: true },
      });

      const nextReceiptNo = (latestReceipt?.receiptNo ?? 0) + 1;

      const createdReceipt = await tx.castingJobReceipt.create({
        data: {
          castingJobId: job.id,
          receiptNo: nextReceiptNo,
          receivedAt: receiptDate,
          receivedByNameSnapshot: trimOrNull(receivedByName),
          remarks: trimOrNull(remarks),
        },
        select: { id: true },
      });

      for (let index = 0; index < resolvedItems.length; index += 1) {
        const entry = resolvedItems[index];
        const jobItem = jobItemsById.get(entry.castingJobItemId);
        if (!jobItem || (jobItem.outputCastingId && jobItem.outputCastingId !== entry.outputCasting.id)) {
          throw new Error("The casting was changed by another receipt. Reload the job.");
        }

        const nextQty = Number(jobItem.receivedQty || 0) + entry.receivedQty;
        const nextWeight = Number(
          (Number(jobItem.receivedWeightKg || 0) + entry.receivedWeightKg).toFixed(3),
        );
        const pendingWeight = Number(
          Math.max(Number(jobItem.issuedWeightKg || 0) - nextWeight, 0).toFixed(3),
        );

        if (nextWeight > Number(jobItem.issuedWeightKg)) throw new Error("Received weight exceeds the remaining issued weight. Reload the job.");

        await tx.castingJobReceiptItem.create({
          data: {
            castingJobReceiptId: createdReceipt.id,
            castingJobItemId: jobItem.id,
            receivedQty: entry.receivedQty,
            receivedWeightKg: entry.receivedWeightKg,
            ratePerKg: entry.ratePerKg,
            laborAmount: latestJob.workerId ? Number((entry.receivedWeightKg * entry.ratePerKg).toFixed(2)) : 0,
            sortOrder: index,
          },
        });

        if (latestJob.workerId) {
          await tx.castingWorkerRate.upsert({
            where: {
              workerId_castingMasterId: {
                workerId: latestJob.workerId,
                castingMasterId: entry.outputCasting.id,
              },
            },
            create: { workerId: latestJob.workerId, castingMasterId: entry.outputCasting.id, ratePerKg: entry.ratePerKg },
            update: { ratePerKg: entry.ratePerKg },
          });
        }

        await tx.castingJobItem.update({
          where: { id: jobItem.id },
          data: {
            outputCastingId: entry.outputCasting.id,
            outputTitle: entry.outputCasting.castingItemName,
            outputUnit: entry.outputCasting.unit,
            receivedQty: nextQty,
            receivedWeightKg: nextWeight,
            pendingWeightKg: pendingWeight,
          },
        });

        if (entry.receivedQty > 0) {
          await postStockMovement(tx, {
            castingMasterId: entry.outputCasting.id,
            movementType: "IN",
            referenceType: "CASTING_JOB",
            referenceId: job.id,
            referenceNo,
            qty: entry.receivedQty,
            movementDate: receiptDate,
            actorName: job.workerNameSnapshot,
            remarks: `Casting receipt (${entry.outputCasting.castingItemName})`,
            createdById: session.user.id,
          });
        }
      }

      const updatedItems = await tx.castingJobItem.findMany({
        where: { castingJobId: job.id },
        select: {
          issuedQty: true,
          issuedWeightKg: true,
          receivedQty: true,
          receivedWeightKg: true,
          pendingWeightKg: true,
        },
      });

      const totalIssuedQty = updatedItems.reduce(
        (sum, item) => sum + Number(item.issuedQty || 0),
        0,
      );
      const totalIssuedWeightKg = Number(
        updatedItems
          .reduce((sum, item) => sum + Number(item.issuedWeightKg || 0), 0)
          .toFixed(3),
      );
      const totalReceivedQty = updatedItems.reduce(
        (sum, item) => sum + Number(item.receivedQty || 0),
        0,
      );
      const totalReceivedWeightKg = Number(
        updatedItems
          .reduce((sum, item) => sum + Number(item.receivedWeightKg || 0), 0)
          .toFixed(3),
      );
      const totalPendingWeightKg = Number(
        updatedItems
          .reduce((sum, item) => sum + Number(item.pendingWeightKg || 0), 0)
          .toFixed(3),
      );
      const yieldPercent =
        totalIssuedWeightKg > 0
          ? Number(((totalReceivedWeightKg / totalIssuedWeightKg) * 100).toFixed(3))
          : null;

      const isClosed = totalPendingWeightKg <= 0;

      await tx.castingJob.update({
        where: { id: job.id },
        data: {
          status: isClosed ? "CLOSED" : "PARTIAL_RECEIVED",
          closedAt: isClosed ? new Date() : null,
          closedById: isClosed ? session.user.id : null,
          updatedById: session.user.id,
          totalIssuedQty,
          totalIssuedWeightKg,
          totalReceivedQty,
          totalReceivedWeightKg,
          totalPendingWeightKg,
          yieldPercent,
        },
      });
    });
  } catch (error: any) {
    return {
      ok: false as const,
      message: error?.message || "Failed to post casting receipt.",
    };
  }

  revalidatePath("/dashboard/manufacturing/casting-jobs");
  revalidatePath(`/dashboard/manufacturing/casting-jobs/${castingJobId}`);
  revalidatePath("/dashboard/inventory/stock");
  revalidatePath("/dashboard/inventory/movements");

  return {
    ok: true as const,
    message: "Casting receipt posted successfully.",
  };
}
