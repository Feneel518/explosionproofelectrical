import type { ProductVariantSearchItem } from "@/lib/types/ProductVariantSeachItem";

/** What the customer wrote, kept on the draft line so the match can be checked against it. */
export type DraftItemRequest = {
  text: string; quantity: number | null; source: string; needsReview: boolean;
  /** Closest catalogue products, best first. */
  options: { variantId: string; label: string }[];
};

/** Every field a draft line takes from the catalogue, the same as choosing the product by hand. */
export function variantItemFields(variant: ProductVariantSearchItem) {
  const images = variant.images ?? [], drawings = variant.drawings ?? [];
  return {
    productId: variant.productId, variantId: variant.id, title: variant.title, description: variant.description,
    sku: variant.sku, typeNumber: variant.typeNumber, hardware: variant.hardware, hsnCode: variant.hsnCode, rating: variant.rating,
    terminals: variant.terminals, gasket: variant.gasket, mounting: variant.mounting, cableEntry: variant.cableEntry, earthing: variant.earthing,
    cutoutSize: variant.cutoutSize, plateSize: variant.plateSize, glass: variant.glass, wireGuard: variant.wireGuard, size: variant.size,
    rpm: variant.rpm, kW: variant.kW, horsePower: variant.horsePower,
    component: variant.component.map((component, sortOrder) => ({ id: component.id ?? crypto.randomUUID(), item: component.item, unit: component.unit ?? "Nos.", sortOrder })),
    showVariantImages: images.length > 0, showVariantDrawings: drawings.length > 0,
    selectedVariantImageIds: images.map(image => image.id), selectedVariantDrawingIds: drawings.map(drawing => drawing.id),
    variantImagesSnapshot: images.map(image => ({ id: image.id, url: image.url, alt: image.alt ?? null, title: image.alt ?? null })),
    variantDrawingsSnapshot: drawings.map(drawing => ({ id: drawing.id, url: drawing.url, title: drawing.title ?? null })),
  };
}
