import { istToday } from "@/lib/shopfloor/format";
import { isMonth } from "@/lib/shopfloor/history";
import { getWorker } from "@/lib/shopfloor/workerAccess";
import { getWorkerHistory } from "@/lib/shopfloor/workerWork";

export const dynamic = "force-dynamic";

/** The worker's own work in one month. Only ever theirs: who they are comes from the phone's sign-in. */
export async function GET(request: Request) {
  const worker = await getWorker();
  if (!worker) return new Response(null, { status: 401 });
  const month = new URL(request.url).searchParams.get("month");
  return Response.json(await getWorkerHistory(worker.id, isMonth(month) ? month : istToday().slice(0, 7)), { headers: { "Cache-Control": "no-store" } });
}
