import { timingSafeEqual } from "node:crypto";
import { getCatalogPdf } from "@/lib/marketing/catalogPdfFile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Builds the catalog soon after a product changes, so visitors do not have to wait for it. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret || ""}`);
  if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const { body, size, built } = await getCatalogPdf();
    await body.cancel();
    return Response.json({ built, size }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Catalog PDF update failed", error instanceof Error ? error.name : "Unknown error");
    return new Response("Catalog update failed", { status: 503 });
  }
}
