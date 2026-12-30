export type ItemMedia = { id: string; url: string; title: string | null };

type MediaSource = {
  variantImagesSnapshot?: unknown;
  selectedVariantImageIds?: string[] | null;
  variantDrawingsSnapshot?: unknown;
  selectedVariantDrawingIds?: string[] | null;
};

/** A photo or drawing offered for a line. `shared` ones belong to the product, not to the chosen variant. */
type CatalogMedia = { id: string; url: string; title?: string | null; alt?: string | null; shared?: boolean };

function savedMedia(snapshot: unknown): ItemMedia[] {
  if (!Array.isArray(snapshot)) return [];
  return snapshot.flatMap((media) => {
    if (!media || typeof media !== "object") return [];
    const { id, url, title, alt } = media as Record<string, unknown>;
    if (typeof id !== "string" || typeof url !== "string" || !url) return [];
    const label = [title, alt].find((value) => typeof value === "string" && value);
    return [{ id, url, title: typeof label === "string" ? label : null }];
  });
}

/** The photos the customer should see: only the chosen ones. */
export function chosenItemImages(item: MediaSource, mainImageUrl?: string | null): ItemMedia[] {
  const images = savedMedia(item.variantImagesSnapshot);
  // With a single photo there was nothing to choose, so follow the product if its photo is replaced later.
  if (images.length < 2) {
    if (mainImageUrl) return [{ id: images[0]?.id ?? "main", url: mainImageUrl, title: images[0]?.title ?? null }];
    return images;
  }
  const selected = new Set(item.selectedVariantImageIds ?? []);
  return images.filter((image) => selected.has(image.id));
}

/** The drawings the customer should see. A single drawing needs no choice. */
export function chosenItemDrawings(item: MediaSource): ItemMedia[] {
  const drawings = savedMedia(item.variantDrawingsSnapshot);
  const selected = new Set(item.selectedVariantDrawingIds ?? []);
  return drawings.length < 2 ? drawings : drawings.filter((drawing) => selected.has(drawing.id));
}

/** Everything that can be offered for a variant: its own photos or drawings first, then the product's. */
export function lineMedia<T extends { id: string; url: string; title: string | null }>(own: T[], shared: T[]) {
  const urls = new Set(own.map((media) => media.url));
  return [
    ...own.map((media) => ({ ...media, shared: false })),
    ...shared.filter((media) => !urls.has(media.url)).map((media) => ({ ...media, shared: true })),
  ];
}

/**
 * What a line stores when a product is picked. The variant's main photo and its drawings are chosen.
 * Shared product files are options to pick from, so one is chosen only when it is the only file there is.
 */
export function newItemMedia(images: CatalogMedia[], drawings: CatalogMedia[]) {
  const snapshot = (media: CatalogMedia[]) => media.map(({ id, url, title, alt }) => {
    const label = title || alt || null;
    return { id, url, alt: label, title: label };
  });
  const defaults = (media: CatalogMedia[]) => {
    const own = media.filter((item) => !item.shared);
    return own.length ? own : media.length === 1 ? media : [];
  };
  const selectedVariantImageIds = defaults(images).slice(0, 1).map((image) => image.id);
  const selectedVariantDrawingIds = defaults(drawings).map((drawing) => drawing.id);
  return {
    showVariantImages: selectedVariantImageIds.length > 0,
    showVariantDrawings: selectedVariantDrawingIds.length > 0,
    selectedVariantImageIds,
    selectedVariantDrawingIds,
    variantImagesSnapshot: snapshot(images),
    variantDrawingsSnapshot: snapshot(drawings),
  };
}
