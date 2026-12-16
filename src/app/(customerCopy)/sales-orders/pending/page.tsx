import { SalesOrderStatus } from "@prisma/client";
import { requirePagePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import PendingCompanySheet from "@/components/customerCopy/sales-order/PendingCompanySheet";
import {
  buildPendingCompanySheet,
  getPendingClientKey,
  getPendingClientName,
  type BomComponentInput,
} from "@/lib/helpers/dashboard/sales/pendingCompanySheet";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: {
  searchParams: Promise<{ client?: string; print?: string }>;
}) {
  await requirePagePermission("sales.read");
  const query = await searchParams;
  const selectedKey = (query.client ?? "").trim();

  // Same scope as the Pending Orders Board: confirmed, not closed, with outstanding lines.
  const orders = await prisma.salesOrder.findMany({
    where: {
      deletedAt: null,
      items: { some: { pendingQty: { gt: 0 } } },
      status: { notIn: [SalesOrderStatus.DRAFT, SalesOrderStatus.CANCELLED, SalesOrderStatus.COMPLETED] },
    },
    orderBy: [{ orderDate: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      orderNo: true,
      orderFy: true,
      poNumber: true,
      orderDate: true,
      deliveryDate: true,
      status: true,
      customerId: true,
      clientName: true,
      clientNameSnapshot: true,
      citySnapshot: true,
      stateSnapshot: true,
      gstinSnapshot: true,
      customer: { select: { companyName: true, city: true, state: true, gstin: true } },
      items: {
        where: { pendingQty: { gt: 0 } },
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          title: true,
          typeNumber: true,
          unit: true,
          qty: true,
          dispatchedQty: true,
          invoicedQty: true,
          pendingQty: true,
          variantId: true,
          product: { select: { name: true } },
          variant: { select: { variant: true, product: { select: { name: true } } } },
        },
      },
    },
  });

  const clientMap = new Map<string, { key: string; label: string; orders: number; pendingQty: number }>();
  for (const order of orders) {
    const key = getPendingClientKey(order);
    const pendingQty = order.items.reduce((sum, item) => sum + item.pendingQty, 0);
    const existing = clientMap.get(key);
    if (existing) {
      existing.orders += 1;
      existing.pendingQty += pendingQty;
    } else {
      clientMap.set(key, { key, label: getPendingClientName(order), orders: 1, pendingQty });
    }
  }
  const clients = Array.from(clientMap.values()).sort((a, b) => a.label.localeCompare(b.label));

  const clientOrders = selectedKey ? orders.filter((order) => getPendingClientKey(order) === selectedKey) : [];
  const first = clientOrders[0];

  const variantIds = Array.from(new Set(
    clientOrders.flatMap((order) => order.items.map((item) => item.variantId)).filter((id): id is string => Boolean(id)),
  ));

  const boms = variantIds.length
    ? await prisma.variantBom.findMany({
        where: { variantId: { in: variantIds }, isActive: true },
        select: {
          variantId: true,
          items: {
            orderBy: { sortOrder: "asc" },
            select: {
              componentType: true,
              qtyPerUnit: true,
              rawMaterialId: true,
              rawMaterial: { select: { companyItemName: true, itemCode: true, unit: true, stockBalance: { select: { qtyAvailable: true } } } },
              castingMasterId: true,
              castingMaster: { select: { castingItemName: true, castingCode: true, unit: true, stockBalance: { select: { qtyAvailable: true } } } },
            },
          },
        },
      })
    : [];

  const bomByVariantId = new Map<string, BomComponentInput[]>();
  for (const bom of boms) {
    const components: BomComponentInput[] = [];
    for (const item of bom.items) {
      if (item.componentType === "RAW_MATERIAL" && item.rawMaterialId && item.rawMaterial) {
        components.push({
          componentType: "RAW_MATERIAL",
          componentId: item.rawMaterialId,
          name: item.rawMaterial.companyItemName,
          code: item.rawMaterial.itemCode,
          unit: item.rawMaterial.unit,
          qtyPerUnit: Number(item.qtyPerUnit),
          availableQty: Number(item.rawMaterial.stockBalance?.qtyAvailable ?? 0),
        });
      } else if (item.componentType === "CASTING" && item.castingMasterId && item.castingMaster) {
        components.push({
          componentType: "CASTING",
          componentId: item.castingMasterId,
          name: item.castingMaster.castingItemName,
          code: item.castingMaster.castingCode,
          unit: item.castingMaster.unit,
          qtyPerUnit: Number(item.qtyPerUnit),
          availableQty: Number(item.castingMaster.stockBalance?.qtyAvailable ?? 0),
        });
      }
    }
    bomByVariantId.set(bom.variantId, components);
  }

  const sheet = first
    ? buildPendingCompanySheet(
        clientOrders.map((order) => ({
          id: order.id,
          orderNo: order.orderNo,
          orderFy: order.orderFy,
          poNumber: order.poNumber,
          orderDate: order.orderDate ? order.orderDate.toISOString() : null,
          deliveryDate: order.deliveryDate,
          status: order.status,
          items: order.items.map((item) => ({
            id: item.id,
            title: item.title,
            variantId: item.variantId,
            productName: item.product?.name || item.variant?.product?.name || null,
            variantName: item.variant?.variant || null,
            typeNumber: item.typeNumber,
            unit: item.unit,
            orderedQty: item.qty,
            dispatchedQty: item.dispatchedQty,
            invoicedQty: item.invoicedQty,
            pendingQty: item.pendingQty,
          })),
        })),
        bomByVariantId,
      )
    : null;

  const company = first
    ? {
        name: getPendingClientName(first),
        location: [first.citySnapshot || first.customer?.city, first.stateSnapshot || first.customer?.state].filter(Boolean).join(", "),
        gstin: first.gstinSnapshot || first.customer?.gstin || null,
      }
    : null;

  return (
    <PendingCompanySheet
      clients={clients}
      selectedKey={first ? selectedKey : ""}
      company={company}
      sheet={sheet}
      generatedAt={new Date().toISOString()}
      autoPrint={query.print === "1" && Boolean(sheet)}
    />
  );
}
