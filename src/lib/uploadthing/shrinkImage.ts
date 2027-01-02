export type ImageLimit = { maxSize: number; quality: number };
/** Product photos also go into the printed catalog, so they stay large. */
export const PRODUCT_PHOTO: ImageLimit = { maxSize: 1600, quality: 0.82 };
/** Casting photos are only looked at on screens. */
export const SHOP_PHOTO: ImageLimit = { maxSize: 1000, quality: 0.72 };

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
const ENDING: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };

/** Makes a photo small before it is uploaded, so only the small file is stored. */
export async function shrinkImage(file: File, { maxSize, quality }: ImageLimit = PRODUCT_PHOTO): Promise<File> {
  // Leave non-raster files untouched: PDFs are technical documents, SVGs need
  // their vectors preserved, and converting animated GIFs would flatten them.
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml" || file.type === "image/gif") return file;

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const next = new window.Image();
      next.onload = () => resolve(next);
      next.onerror = reject;
      next.src = objectUrl;
    });
    const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    let small = await toBlob(canvas, "image/webp", quality);
    // Safari cannot write WebP and gives a large PNG instead. A PNG may be a cut-out, so it stays one.
    if (small?.type !== "image/webp" && file.type !== "image/png") small = await toBlob(canvas, "image/jpeg", quality);
    if (!small || (scale === 1 && small.size >= file.size)) return file;
    return new File([small], `${file.name.replace(/\.[^.]+$/, "") || "product-image"}.${ENDING[small.type] ?? "png"}`, { type: small.type, lastModified: file.lastModified });
  } catch {
    // Some browser-decoded formats are unsupported by canvas. Uploading the
    // original is safer than preventing the user from completing their work.
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
