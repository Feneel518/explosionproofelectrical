import { formatFinancialDocumentNumber } from "@/lib/helpers/globalHelpers/financialYear";

/**
 * Builds the "company pending sheet": every pending sales order for one
 * customer, plus the clubbed (combined) product quantities across those
 * orders and the clubbed raw-material / casting requirement from active BOMs.
 * Pure function so it can be tested without a database.
 */

export type SheetItemInput = {
  id: string;
  title: string | null;
  variantId: string | null;
  productName: string | null;
  variantName: string | null;
  typeNumber: string | null;
  unit: string | null;
  orderedQty: number;
  dispatchedQty: number;
  invoicedQty: number;
  pendingQty: number;
};

export type SheetOrderInput = {
  id: string;
  orderNo: number;
  orderFy: string;
  poNumber: string | null;
  orderDate: string | null;
  deliveryDate: string | null;
  status: string;
  items: SheetItemInput[];
};

export type BomComponentInput = {
  componentType: "RAW_MATERIAL" | "CASTING";
  componentId: string;
  name: string;
  code: string | null;
  unit: string | null;
  qtyPerUnit: number;
  availableQty: number;
};

export type SheetOrderLine = {
  id: string;
  label: string;
  typeNumber: string | null;
  unit: string;
  orderedQty: number;
  dispatchedQty: number;
  pendingQty: number;
};

export type SheetOrder = {
  id: string;
  orderLabel: string;
  poNumber: string | null;
  orderDate: string | null;
  deliveryDate: string | null;
  status: string;
  totalPendingQty: number;
  lines: SheetOrderLine[];
};

export type ClubbedProduct = {
  key: string;
  label: string;
  typeNumber: string | null;
  unit: string;
  pendingQty: number;
  hasBom: boolean;
  breakdown: Array<{ orderId: string; orderLabel: string; qty: number }>;
};

export type ClubbedMaterial = {
  key: string;
  componentType: "RAW_MATERIAL" | "CASTING";
  name: string;
  code: string | null;
  unit: string;
  requiredQty: number;
  availableQty: number;
  shortageQty: number;
  usedIn: string[];
};

export type PendingCompanySheet = {
  orders: SheetOrder[];
  products: ClubbedProduct[];
  materials: ClubbedMaterial[];
  productsWithoutBom: ClubbedProduct[];
  totals: { orders: number; lines: number; pendingQty: number; products: number };
};

export function normalizeKey(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function getPendingClientName(row: {
  customer: { companyName: string } | null;
  clientNameSnapshot: string | null;
  clientName: string | null;
}) {
  return row.customer?.companyName || row.clientNameSnapshot || row.clientName || "Unknown Client";
}

/** Same identity rule as the Pending Orders Board, so a board filter maps 1:1 to this sheet. */
export function getPendingClientKey(row: {
  customerId: string | null;
  customer: { companyName: string } | null;
  clientNameSnapshot: string | null;
  clientName: string | null;
}) {
  return row.customerId || `client:${normalizeKey(getPendingClientName(row))}`;
}

export function sheetItemLabel(item: Pick<SheetItemInput, "title" | "productName" | "variantName">) {
  return item.title?.trim() || [item.productName, item.variantName].filter(Boolean).join(" - ") || "Unnamed Product";
}

const round3 = (value: number) => Math.round(value * 1000) / 1000;

export function buildPendingCompanySheet(
  orders: SheetOrderInput[],
  bomByVariantId: Map<string, BomComponentInput[]>,
): PendingCompanySheet {
  const sheetOrders: SheetOrder[] = [];
  const productMap = new Map<string, ClubbedProduct & { variantId: string | null }>();

  for (const order of orders) {
    const orderLabel = formatFinancialDocumentNumber(order.orderFy, order.orderNo);
    const lines: SheetOrderLine[] = [];

    for (const item of order.items) {
      const pendingQty = Math.max(0, Math.trunc(Number(item.pendingQty) || 0));
      if (pendingQty <= 0) continue;

      const label = sheetItemLabel(item);
      const unit = item.unit?.trim() || "Nos";
      lines.push({
        id: item.id,
        label,
        typeNumber: item.typeNumber,
        unit,
        orderedQty: item.orderedQty,
        dispatchedQty: item.dispatchedQty,
        pendingQty,
      });

      // Club identical products: same catalog variant AND same line title, so
      // differently-specified lines of one variant are never merged silently.
      const key = `${item.variantId ?? "free"}|${normalizeKey(label)}|${normalizeKey(unit)}`;
      const existing = productMap.get(key);
      if (existing) {
        existing.pendingQty += pendingQty;
        const prior = existing.breakdown.find((row) => row.orderId === order.id);
        if (prior) prior.qty += pendingQty;
        else existing.breakdown.push({ orderId: order.id, orderLabel, qty: pendingQty });
      } else {
        productMap.set(key, {
          key,
          variantId: item.variantId,
          label,
          typeNumber: item.typeNumber,
          unit,
          pendingQty,
          hasBom: Boolean(item.variantId && bomByVariantId.get(item.variantId)?.length),
          breakdown: [{ orderId: order.id, orderLabel, qty: pendingQty }],
        });
      }
    }

    if (!lines.length) continue;
    sheetOrders.push({
      id: order.id,
      orderLabel,
      poNumber: order.poNumber,
      orderDate: order.orderDate,
      deliveryDate: order.deliveryDate,
      status: order.status,
      totalPendingQty: lines.reduce((sum, line) => sum + line.pendingQty, 0),
      lines,
    });
  }

  const products = Array.from(productMap.values()).sort((a, b) => a.label.localeCompare(b.label));

  const materialMap = new Map<string, ClubbedMaterial & { usedInSet: Set<string> }>();
  for (const product of products) {
    if (!product.variantId) continue;
    for (const component of bomByVariantId.get(product.variantId) ?? []) {
      const perUnit = Number(component.qtyPerUnit) || 0;
      if (perUnit <= 0) continue;
      const key = `${component.componentType}:${component.componentId}`;
      const required = product.pendingQty * perUnit;
      const existing = materialMap.get(key);
      if (existing) {
        existing.requiredQty += required;
        existing.usedInSet.add(product.label);
      } else {
        materialMap.set(key, {
          key,
          componentType: component.componentType,
          name: component.name,
          code: component.code,
          unit: component.unit?.trim() || "Nos",
          requiredQty: required,
          availableQty: Number(component.availableQty) || 0,
          shortageQty: 0,
          usedIn: [],
          usedInSet: new Set([product.label]),
        });
      }
    }
  }

  const materials = Array.from(materialMap.values())
    .map(({ usedInSet, ...row }) => ({
      ...row,
      requiredQty: round3(row.requiredQty),
      availableQty: round3(row.availableQty),
      shortageQty: round3(Math.max(0, row.requiredQty - row.availableQty)),
      usedIn: Array.from(usedInSet).sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => a.componentType.localeCompare(b.componentType) || a.name.localeCompare(b.name));

  const cleanProducts: ClubbedProduct[] = products.map((row) => ({
    key: row.key, label: row.label, typeNumber: row.typeNumber, unit: row.unit,
    pendingQty: row.pendingQty, hasBom: row.hasBom, breakdown: row.breakdown,
  }));

  return {
    orders: sheetOrders,
    products: cleanProducts,
    materials,
    productsWithoutBom: cleanProducts.filter((row) => !row.hasBom),
    totals: {
      orders: sheetOrders.length,
      lines: sheetOrders.reduce((sum, order) => sum + order.lines.length, 0),
      pendingQty: sheetOrders.reduce((sum, order) => sum + order.totalPendingQty, 0),
      products: cleanProducts.length,
    },
  };
}
