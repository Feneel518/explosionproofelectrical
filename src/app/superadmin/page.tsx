import type { Metadata } from "next";

import InventoryTrackingPanel from "@/components/superadmin/InventoryTrackingPanel";
import ProductApprovalPortal from "@/components/superadmin/ProductApprovalPortal";
import { requireProductOwner } from "@/lib/check/requireProductOwner";
import { prisma } from "@/lib/prisma/db";
import { getProductApprovalSettings } from "@/lib/products/approval";

export const metadata: Metadata = {
  title: "Owner Dashboard",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type TrackingSource = {
  id: string; name: string; code: string | null; unit: string; trackStock: boolean;
  stockTrackingStartedAt: Date | null; stockBalance: { qtyOnHand: unknown } | null; _count: { bomItems: number };
};

const shapeTrackingRow = (row: TrackingSource) => ({
  id: row.id,
  name: row.name,
  code: row.code,
  unit: row.unit,
  tracked: row.trackStock,
  trackingStartedAt: row.stockTrackingStartedAt?.toISOString() ?? null,
  qtyOnHand: Number(row.stockBalance?.qtyOnHand ?? 0),
  bomUses: row._count.bomItems,
});

export default async function SuperadminPage() {
  await requireProductOwner();

  const activeBomItems = { where: { bom: { isActive: true } } };
  const [inventorySettings, raws, castings, nonZeroBalances, activeBoms] = await Promise.all([
    prisma.inventorySetting.findUnique({ where: { id: "default" } }),
    prisma.rawMaterial.findMany({
      where: { deletedAt: null, status: "ACTIVE" },
      orderBy: [{ trackStock: "desc" }, { companyItemName: "asc" }],
      select: {
        id: true, companyItemName: true, itemCode: true, unit: true, trackStock: true, stockTrackingStartedAt: true,
        stockBalance: { select: { qtyOnHand: true } },
        _count: { select: { bomItems: activeBomItems } },
      },
    }),
    prisma.castingMaster.findMany({
      where: { deletedAt: null, status: "ACTIVE" },
      orderBy: [{ trackStock: "desc" }, { castingItemName: "asc" }],
      select: {
        id: true, castingItemName: true, castingCode: true, unit: true, trackStock: true, stockTrackingStartedAt: true,
        stockBalance: { select: { qtyOnHand: true } },
        _count: { select: { bomItems: activeBomItems } },
      },
    }),
    prisma.stockBalance.count({ where: { qtyOnHand: { not: 0 } } }),
    prisma.variantBom.count({ where: { isActive: true, items: { some: {} } } }),
  ]);

  const [settings, pending, recent, grouped, liveProducts] = await Promise.all([
    getProductApprovalSettings(),
    prisma.productApprovalRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      include: { requester: { select: { name: true, email: true } } },
    }),
    prisma.productApprovalRequest.findMany({
      where: { status: { in: ["APPROVED", "REJECTED"] } },
      orderBy: { reviewedAt: "desc" },
      take: 8,
      include: { requester: { select: { name: true, email: true } } },
    }),
    prisma.productApprovalRequest.groupBy({ by: ["status"], _count: true }),
    prisma.product.count({ where: { deletedAt: null } }),
  ]);

  const count = (status: "PENDING" | "APPROVED" | "REJECTED") =>
    grouped.find((row) => row.status === status)?._count ?? 0;
  const shape = (item: (typeof pending)[number]) => ({
    ...item,
    createdAt: item.createdAt.toISOString(),
    updatedAt: undefined,
    reviewedAt: item.reviewedAt?.toISOString() ?? null,
    payload: item.payload as Record<string, unknown>,
  });

  return (
    <ProductApprovalPortal
      pendingItems={pending.map(shape)}
      recentItems={recent.map(shape)}
      initialSettings={{
        approvalEmail: settings.approvalEmail,
        requireProductApproval: settings.requireProductApproval,
        requireVariantApproval: settings.requireVariantApproval,
        sendEmailNotifications: settings.sendEmailNotifications,
      }}
      counts={{
        pending: count("PENDING"),
        approved: count("APPROVED"),
        rejected: count("REJECTED"),
        liveProducts,
      }}
      inventorySection={
        <InventoryTrackingPanel
          mode={inventorySettings?.trackingMode === "SELECTED" ? "SELECTED" : "ALL"}
          stockResetAt={inventorySettings?.stockResetAt?.toISOString() ?? null}
          nonZeroBalances={nonZeroBalances}
          activeBoms={activeBoms}
          rawMaterials={raws.map((row) => shapeTrackingRow({ ...row, name: row.companyItemName, code: row.itemCode }))}
          castings={castings.map((row) => shapeTrackingRow({ ...row, name: row.castingItemName, code: row.castingCode }))}
        />
      }
    />
  );
}
