"use server";

import { requirePermission } from "@/lib/check/permissions";
import { formatFinancialDocumentNumber } from "@/lib/helpers/globalHelpers/financialYear";
import { prisma } from "@/lib/prisma/db";

export async function getPurchaseOrderRateAction({
  supplierId,
  rawMaterialId,
  unit,
}: {
  supplierId: string;
  rawMaterialId: string;
  unit: string;
}) {
  await requirePermission("purchase.write");

  if (!supplierId || !rawMaterialId || !unit.trim()) return null;

  const material = { rawMaterialId, unit: { equals: unit.trim(), mode: "insensitive" as const } };
  const previousOrder = await prisma.purchaseOrderItem.findFirst({
    where: {
      ...material,
      unitPrice: { gt: 0 },
      purchaseOrder: { supplierId, status: { in: ["FINALIZED", "SENT"] } },
    },
    orderBy: [
      { purchaseOrder: { orderDate: "desc" } },
      { purchaseOrder: { createdAt: "desc" } },
      { purchaseOrderId: "desc" },
      { sortOrder: "asc" },
      { id: "asc" },
    ],
    select: {
      unitPrice: true,
      purchaseOrder: { select: { poNo: true, poFy: true, orderDate: true } },
    },
  });

  if (previousOrder) {
    const { poFy, poNo, orderDate } = previousOrder.purchaseOrder;
    return {
      unitPrice: Number(previousOrder.unitPrice),
      source: "PO",
      documentNumber: formatFinancialDocumentNumber(poFy, poNo),
      date: orderDate.toISOString(),
    };
  }

  const previousReceipt = await prisma.goodsReceiptNoteItem.findFirst({
    where: {
      ...material,
      unitCost: { gt: 0 },
      grn: { supplierId, status: "FINALIZED" },
    },
    orderBy: [
      { grn: { receivedAt: "desc" } },
      { grn: { createdAt: "desc" } },
      { grnId: "desc" },
      { sortOrder: "asc" },
      { id: "asc" },
    ],
    select: {
      unitCost: true,
      grn: { select: { grnNo: true, grnFy: true, receivedAt: true } },
    },
  });

  if (!previousReceipt) return null;

  const { grnFy, grnNo, receivedAt } = previousReceipt.grn;
  return {
    unitPrice: Number(previousReceipt.unitCost),
    source: "GRN",
    documentNumber: formatFinancialDocumentNumber(grnFy, grnNo),
    date: receivedAt.toISOString(),
  };
}
