import { getWorker } from "@/lib/shopfloor/workerAccess";
import { getProductParts } from "@/lib/shopfloor/workerWork";

export const dynamic = "force-dynamic";

/** The parts of a product, loaded only when an assembly worker reports one bad. */
export async function GET(request: Request) {
  const worker = await getWorker();
  if (!worker) return new Response(null, { status: 401 });
  const variantId = new URL(request.url).searchParams.get("product");
  if (worker.section !== "ASSEMBLY" || !variantId) return new Response(null, { status: 404 });
  return Response.json(await getProductParts(variantId), { headers: { "Cache-Control": "no-store" } });
}
