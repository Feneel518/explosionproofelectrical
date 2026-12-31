import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { isProductImageKey, PRODUCT_IMAGE_HOST, STUDIO_VERSION } from "@/lib/marketing/productImage";
import { renderStudioImage } from "@/lib/marketing/productStudio";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_BYTES = 12 * 1024 * 1024;

class MissingUpload extends Error {}

/** Kept across deployments, unlike the CDN copy, so each photo is only ever drawn once per STUDIO_VERSION. */
const studioImage = unstable_cache(async (key: string) => {
  const response = await fetch(originalUrl(key), { signal: AbortSignal.timeout(12_000), redirect: "error", cache: "no-store" });
  if (response.status === 404) throw new MissingUpload();
  if (!response.ok) throw new Error(`Upload returned ${response.status}.`);
  if (Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error("Upload is too large.");
  return (await renderStudioImage(Buffer.from(await response.arrayBuffer()), key)).toString("base64");
}, ["product-studio", String(STUDIO_VERSION)], { revalidate: false });

const originalUrl = (key: string) => `https://${PRODUCT_IMAGE_HOST}/f/${key}`;

/** An uploaded product photo in the shared catalog look. */
export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!isProductImageKey(key)) return new NextResponse(null, { status: 404 });

  // One address per picture, so odd query strings cannot make the server draw it again.
  const url = new URL(request.url);
  if (url.search !== `?v=${STUDIO_VERSION}`) {
    return new NextResponse(null, { status: 307, headers: { Location: `/product-image/${key}?v=${STUDIO_VERSION}` } });
  }

  try {
    const image = Buffer.from(await studioImage(key), "base64");
    return new NextResponse(new Uint8Array(image), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable" },
    });
  } catch (error) {
    if (error instanceof MissingUpload) return new NextResponse(null, { status: 404 });
    // A plain photo is better than none.
    console.error("Product image could not be prepared:", key, error);
    return new NextResponse(null, { status: 307, headers: { Location: originalUrl(key), "Cache-Control": "no-store" } });
  }
}
