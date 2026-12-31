/** Our own UploadThing app. Only its files are ever fetched and restyled. */
export const PRODUCT_IMAGE_HOST = "z4zi8ouylj.ufs.sh";

/** Raise this whenever the look in productStudio.ts changes, so browsers and the CDN fetch new pictures. */
export const STUDIO_VERSION = 1;

const KEY = /^[A-Za-z0-9_-]{10,120}$/;

export const isProductImageKey = (key: string) => KEY.test(key);

/**
 * The catalog version of an uploaded product photo: same scale, framing and exposure as every other one.
 * The upload itself is never changed. Anything that is not one of our uploads is returned as it is.
 */
export function studioImageUrl(src: string): string {
  if (!URL.canParse(src)) return src;
  const url = new URL(src);
  const key = url.pathname.match(/^\/f\/([^/]+)$/)?.[1] ?? "";
  if (url.protocol !== "https:" || url.host !== PRODUCT_IMAGE_HOST || !isProductImageKey(key)) return src;
  return `/product-image/${key}?v=${STUDIO_VERSION}`;
}
