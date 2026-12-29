import { timingSafeEqual } from "node:crypto";
import { refreshWebsiteSearchIndex } from "@/lib/marketing/search/vectors";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret || ""}`);
  if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    return Response.json(await refreshWebsiteSearchIndex(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Website search indexing failed", error instanceof Error ? error.name : "UnknownError");
    return new Response("Search indexing failed", { status: 503 });
  }
}
