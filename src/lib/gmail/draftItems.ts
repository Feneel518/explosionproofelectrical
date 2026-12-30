import { lineMedia } from "@/lib/sales/itemImages";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { catalogItemTitle, catalogProductName, catalogVariantName } from "@/lib/products/catalogNames";
import type { ProductVariantSearchItem } from "@/lib/types/ProductVariantSeachItem";
import type { ExtractedOrderPdf } from "./orderPdfSchema";
import { buildProductIndex, chosenMatch, matchProducts, type ProductIndex } from "./productMatch";
import { variantItemFields, type DraftItemRequest } from "./draftItemFields";

export type DraftKind = "QUOTATION" | "ORDER";
type ReadItem = ExtractedOrderPdf["items"][number];
export type PreparedItem = Pick<ReadItem, "title" | "description" | "sku" | "typeNumber" | "hsnCode" | "quantity" | "unit" | "unitPrice" | "needsReview"> & {
  source: string; variantId: string | null; options: DraftItemRequest["options"];
};
export type PreparedDraft = {
  poNumber: string | null; poDate: string | null; buyerName: string | null; currency: string | null;
  warnings: string[]; sources: string[]; items: PreparedItem[];
};

/** The active catalogue with what was sold before, which separates otherwise similar products. */
export async function loadProductIndex(db: Pick<Prisma.TransactionClient, "productVariant" | "salesOrderItem">, customerId: string | null): Promise<ProductIndex> {
  const [variants, sales] = await Promise.all([
    db.productVariant.findMany({ where: { status: "ACTIVE", product: { deletedAt: null, status: "ACTIVE" } }, select: {
      id: true, productId: true, variant: true, displayName: true, sku: true, typeNumber: true, rating: true, size: true, horsePower: true, cableEntry: true,
      product: { select: { name: true, displayName: true } },
    } }),
    db.salesOrderItem.findMany({ where: { variantId: { not: null }, salesOrder: { deletedAt: null, status: { notIn: ["DRAFT", "CANCELLED"] } } },
      select: { variantId: true, unitPrice: true, salesOrder: { select: { customerId: true } } }, orderBy: { createdAt: "desc" }, take: 6000 }),
  ]);
  const history = new Map<string, { sold: number; mine: number; prices: number[]; own: number[] }>();
  for (const sale of sales) {
    const row = history.get(sale.variantId!) ?? { sold: 0, mine: 0, prices: [], own: [] };
    const price = Number(sale.unitPrice);
    row.sold++; if (price > 0) row.prices.push(price);
    if (customerId && sale.salesOrder.customerId === customerId) { row.mine++; if (price > 0) row.own.push(price); }
    history.set(sale.variantId!, row);
  }
  return buildProductIndex(variants.map(variant => {
    const sold = history.get(variant.id);
    return {
      variantId: variant.id, productId: variant.productId, productName: catalogProductName(variant.product), productAliases: [variant.product.name],
      variantName: catalogVariantName(variant), variantAliases: [variant.variant], sku: variant.sku, typeNumber: variant.typeNumber,
      rating: variant.rating, size: variant.size, horsePower: variant.horsePower, cableEntry: variant.cableEntry,
      sold: sold?.sold, soldToCustomer: sold?.mine, prices: sold?.prices, customerPrices: sold?.own,
    };
  }));
}

export function matchReadItems(items: ReadItem[], source: string, index: ProductIndex): PreparedItem[] {
  return items.map(item => {
    const matches = matchProducts(item, index);
    const { title, description, sku, typeNumber, hsnCode, quantity, unit, unitPrice, needsReview } = item;
    return { title, description, sku, typeNumber, hsnCode, quantity, unit, unitPrice, needsReview, source,
      variantId: chosenMatch(matches)?.product.variantId ?? null,
      options: matches.filter(match => match.score >= 40).map(({ product }) => ({ variantId: product.variantId, label: [product.productName, product.variantName].filter(Boolean).join(" - ") })) };
  });
}

export async function loadVariantItems(db: Pick<Prisma.TransactionClient, "productVariant">, ids: string[]) {
  const rows = ids.length ? await db.productVariant.findMany({ where: { id: { in: ids }, status: "ACTIVE", product: { deletedAt: null, status: "ACTIVE" } }, include: {
    product: { select: { name: true, displayName: true, hardware: true, hsnCode: true, shortDesc: true,
      images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, url: true, title: true } }, drawings: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, url: true, title: true } } } },
    images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, url: true, title: true } }, drawings: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, url: true, title: true } },
    components: { select: { component: { select: { id: true, item: true, unit: true } } } },
  } }) : [];
  return new Map(rows.map(row => [row.id, {
    id: row.id, productId: row.productId, productName: catalogProductName(row.product), variantName: catalogVariantName(row), title: catalogItemTitle(row.product, row),
    description: row.product.shortDesc, hardware: row.product.hardware, hsnCode: row.product.hsnCode,
    sku: row.sku, typeNumber: row.typeNumber, rating: row.rating, terminals: row.terminals, gasket: row.gasket, mounting: row.mounting,
    cableEntry: row.cableEntry, earthing: row.earthing, cutoutSize: row.cutoutSize, plateSize: row.plateSize, glass: row.glass, wireGuard: row.wireGuard,
    size: row.size, rpm: row.rpm, kW: row.kW, horsePower: row.horsePower,
    images: lineMedia(row.images, row.product.images), drawings: lineMedia(row.drawings, row.product.drawings),
    component: row.components.map(({ component }) => component),
  } satisfies ProductVariantSearchItem]));
}

const unitName = (unit: string | null) => !unit || /^(?:ea|each|nos?\.?|pcs?\.?|pieces?|numbers?|units?)$/i.test(unit.trim()) ? "Nos" : unit.trim();

/** Draft lines. A price is filled only from the customer's own order; quotations are priced by you. */
export function draftItems(kind: DraftKind, prepared: PreparedDraft, variants: Map<string, ProductVariantSearchItem>) {
  const rupees = !prepared.currency || prepared.currency.toUpperCase() === "INR";
  return prepared.items.map((item, sortOrder) => {
    const variant = item.variantId ? variants.get(item.variantId) : undefined;
    const qty = Math.max(1, Math.round(item.quantity ?? 1));
    const price = kind === "ORDER" && rupees ? item.unitPrice : null;
    const request: DraftItemRequest = {
      text: [item.title, item.description].filter((part, index, parts) => part && parts.indexOf(part) === index).join("\n").slice(0, 1500),
      quantity: item.quantity, source: item.source, options: item.options, needsReview: item.needsReview || item.quantity === null || item.quantity !== qty,
    };
    return {
      id: randomUUID(), productId: null, variantId: null, title: item.title.trim() || "Item", description: item.description,
      sku: item.sku, typeNumber: item.typeNumber, hsnCode: item.hsnCode, component: [],
      showVariantImages: false, showVariantDrawings: false, selectedVariantImageIds: [], selectedVariantDrawingIds: [], variantImagesSnapshot: [], variantDrawingsSnapshot: [],
      ...(variant ? variantItemFields(variant) : {}),
      poReference: kind === "ORDER" ? prepared.poNumber : null, qty, unit: unitName(item.unit), sortOrder, request,
      ...(kind === "ORDER" ? {
        unitPrice: price ?? 0, dispatchedQty: 0, invoicedQty: 0, pendingQty: qty,
        lineSubtotal: Math.round(qty * (price ?? 0) * 100) / 100, lineGstTotal: 0, lineGrandTotal: Math.round(qty * (price ?? 0) * 100) / 100,
      } : { unitPrice: "" }),
    };
  });
}
