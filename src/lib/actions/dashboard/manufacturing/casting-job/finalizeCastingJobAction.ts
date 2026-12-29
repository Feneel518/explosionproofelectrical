"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/check/permissions";
import { formatFinancialDocumentNumber } from "@/lib/helpers/globalHelpers/financialYear";
import { postStockMovement } from "@/lib/helpers/inventory/postStockMovement";
import { getUntrackedStockIds } from "@/lib/helpers/inventory/stockTracking";
import { prisma } from "@/lib/prisma/db";
import { FINALIZE_TRANSACTION_OPTIONS } from "@/lib/prisma/transactionOptions";
import { CastingJobDraftData } from "./createDraftCastingJobAction";

function toInt(value: unknown, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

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

export async function finalizeCastingJobAction(id: string) {
  const session = await requirePermission("production.write");

  const job = await prisma.castingJob.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      jobNo: true,
      jobFy: true,
      draftData: true,
      draftVersion: true,
    },
  });

  if (!job) {
    return { ok: false as const, message: "Casting job not found." };
  }

  if (job.status !== "DRAFT") {
    return {
      ok: false as const,
      message: "Only draft casting job can be finalized.",
    };
  }

  const draft = job.draftData as CastingJobDraftData | null;
  if (!draft) {
    return { ok: false as const, message: "Casting job draft data missing." };
  }

  if (!draft.items?.length) {
    return { ok: false as const, message: "Add at least one casting item." };
  }

  const workerType =
    draft.header.workerType === "JOB_WORK"
      ? "JOB_WORK"
      : draft.header.workerType === "CONTRACT"
        ? "CONTRACT"
        : "IN_HOUSE";
  const workerId = trimOrNull(draft.header.workerId);
  const supplierId = trimOrNull(draft.header.supplierId);
  if (!workerId && (workerType !== "JOB_WORK" || !supplierId)) {
    return {
      ok: false as const,
      message: workerType === "JOB_WORK" ? "Select a foundry, die holder, or casting worker." : "Select a casting worker.",
    };
  }

  const preparedItems: Array<{
    id: string;
    inputRawMaterialId: string;
    inputTitle: string;
    inputUnit: string | null;
    issuedQty: number;
    issuedWeightKg: number;
    expectedOutputWeightKg: number | null;
    sortOrder: number;
  }> = [];
  for (let index = 0; index < draft.items.length; index += 1) {
    const item = draft.items[index];
    const issuedQty = toInt(item.issuedQty, 0);
    const issuedWeightKg = toDecimal3(item.issuedWeightKg, 0);

    if (!item.inputRawMaterialId) {
      return {
        ok: false as const,
        message: `Select aluminum scrap or ingot at row ${index + 1}.`,
      };
    }
    if (issuedWeightKg <= 0) {
      return {
        ok: false as const,
        message: `Enter issued weight at row ${index + 1}.`,
      };
    }
    const jalan = item.expectedJalanPercent;
    if (jalan != null && (!Number.isFinite(jalan) || jalan < 0 || jalan > 100)) {
      return { ok: false as const, message: `Enter a jalan percentage from 0 to 100 at row ${index + 1}.` };
    }

    preparedItems.push({
      id: item.id || crypto.randomUUID(),
      inputRawMaterialId: item.inputRawMaterialId,
      inputTitle: (item.inputTitle || "Input Material").trim(),
      inputUnit: trimOrNull(item.inputUnit),
      issuedQty,
      issuedWeightKg,
      expectedOutputWeightKg: jalan == null ? null : toDecimal3(issuedWeightKg - toDecimal3(issuedWeightKg * jalan / 100)),
      sortOrder: Number.isFinite(item.sortOrder) ? item.sortOrder : index,
    });
  }

  const inputIds = Array.from(
    new Set(preparedItems.map((item) => item.inputRawMaterialId)),
  );
  const [inputMaterials, worker, supplier] = await Promise.all([
    prisma.rawMaterial.findMany({
      where: { id: { in: inputIds }, status: "ACTIVE", deletedAt: null },
      select: { id: true, unit: true, companyItemName: true },
    }),
    workerId ? prisma.worker.findFirst({
      where: { id: workerId, status: "ACTIVE", kind: "CASTING", deletedAt: null },
      select: { id: true, name: true },
    }) : null,
    supplierId ? prisma.supplier.findFirst({
      where: { id: supplierId, status: "ACTIVE", deletedAt: null },
      select: { id: true, companyName: true },
    }) : null,
  ]);

  if (workerId && !worker) {
    return { ok: false as const, message: "Selected worker is not active or no longer exists." };
  }

  if (supplierId && !supplier) {
    return { ok: false as const, message: "Selected supplier is not active or no longer exists." };
  }
  const recipientName = worker?.name ?? supplier!.companyName;

  if (inputMaterials.length !== inputIds.length) {
    return {
      ok: false as const,
      message: "One or more input raw materials are inactive or no longer exist.",
    };
  }
  for (const material of inputMaterials) {
    if (!/^(kgs?\.?|kilograms?)$/i.test(material.unit.trim())) {
      return { ok: false as const, message: `${material.companyItemName} must be stocked in kg before issuing it by weight.` };
    }
  }

  const stockBalances = await prisma.stockBalance.findMany({
    where: { rawMaterialId: { in: inputIds } },
    select: { rawMaterialId: true, qtyOnHand: true },
  });

  const onHandByRawMaterialId = new Map<string, number>();
  for (const row of stockBalances) {
    if (!row.rawMaterialId) continue;
    onHandByRawMaterialId.set(row.rawMaterialId, Number(row.qtyOnHand || 0));
  }

  const requestedWeightByRawMaterialId = new Map<string, number>();
  for (const item of preparedItems) {
    const current = requestedWeightByRawMaterialId.get(item.inputRawMaterialId) ?? 0;
    requestedWeightByRawMaterialId.set(
      item.inputRawMaterialId,
      toDecimal3(current + item.issuedWeightKg),
    );
  }

  const untracked = await getUntrackedStockIds(prisma, { rawMaterialIds: inputIds });
  for (const [rawMaterialId, requestedWeight] of requestedWeightByRawMaterialId) {
    if (untracked.rawMaterialIds.has(rawMaterialId)) continue;
    const availableWeight = onHandByRawMaterialId.get(rawMaterialId) ?? 0;
    if (requestedWeight > availableWeight) {
      return {
        ok: false as const,
        message: `Issued weight cannot exceed available stock (requested ${requestedWeight.toFixed(3)} kg, available ${availableWeight.toFixed(3)} kg).`,
      };
    }
  }

  const issueDate = toDateOrNull(draft.header.issueDate) ?? new Date();
  const expectedReturnDate = toDateOrNull(draft.header.expectedReturnDate);

  const totalIssuedQty = preparedItems.reduce((sum, item) => sum + item.issuedQty, 0);
  const totalIssuedWeightKg = Number(
    preparedItems.reduce((sum, item) => sum + item.issuedWeightKg, 0).toFixed(3),
  );

  const referenceNo = formatFinancialDocumentNumber(job.jobFy, job.jobNo);

  try {
    await prisma.$transaction(async (tx) => {
      await tx.castingJob.update({ where: { id: job.id, status: "DRAFT", draftVersion: job.draftVersion }, data: { draftVersion: { increment: 1 } } });
      await tx.castingJob.update({
        where: { id: job.id },
        data: {
          status: "IN_PROGRESS",
          workerType,
          workerId: worker?.id ?? null,
          workerNameSnapshot: recipientName,
          supplierId: supplierId ?? null,
          issueDate,
          expectedReturnDate,
          remarks: trimOrNull(draft.header.remarks),
          finalizedAt: new Date(),
          finalizedById: session.user.id,
          updatedById: session.user.id,
          totalIssuedQty,
          totalIssuedWeightKg,
          totalReceivedQty: 0,
          totalReceivedWeightKg: 0,
          totalPendingWeightKg: totalIssuedWeightKg,
          yieldPercent: 0,
        },
      });

      await tx.castingJobItem.deleteMany({
        where: { castingJobId: job.id },
      });

      for (const item of preparedItems) {
        await tx.castingJobItem.create({
          data: {
            id: item.id,
            castingJobId: job.id,
            inputRawMaterialId: item.inputRawMaterialId,
            outputCastingId: null,
            inputTitle: item.inputTitle,
            outputTitle: "Select casting when receiving",
            inputUnit: item.inputUnit,
            outputUnit: null,
            issuedQty: item.issuedQty,
            issuedWeightKg: item.issuedWeightKg,
            expectedOutputQty: null,
            expectedOutputWeightKg: item.expectedOutputWeightKg,
            receivedQty: 0,
            receivedWeightKg: 0,
            pendingWeightKg: item.issuedWeightKg,
            sortOrder: item.sortOrder,
          },
        });

        await postStockMovement(tx, {
          rawMaterialId: item.inputRawMaterialId,
          movementType: "OUT",
          referenceType: "CASTING_JOB",
          referenceId: job.id,
          referenceNo,
          qty: item.issuedWeightKg,
          movementDate: issueDate,
          actorName: recipientName,
          remarks: `Casting job issue (${item.inputTitle})`,
          createdById: session.user.id,
        });
      }
    }, FINALIZE_TRANSACTION_OPTIONS);
  } catch (error: any) {
    return {
      ok: false as const,
      message: error?.message || "Failed to finalize casting job.",
    };
  }

  revalidatePath("/dashboard/manufacturing/casting-jobs");
  revalidatePath(`/dashboard/manufacturing/casting-jobs/${id}`);
  revalidatePath("/dashboard/inventory/stock");
  revalidatePath("/dashboard/inventory/movements");

  return { ok: true as const, message: "Casting job started successfully." };
}
