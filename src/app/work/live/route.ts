import { requirePermission } from "@/lib/check/permissions";
import { liveVersion } from "@/lib/shopfloor/live";
import { getWorker } from "@/lib/shopfloor/workerAccess";

export const dynamic = "force-dynamic";

/** Open shop screens ask this every few seconds: the workers' phones and the office. */
export async function GET() {
  if (!(await getWorker()) && !(await requirePermission("production.read").catch(() => null))) return new Response(null, { status: 401 });
  return new Response(await liveVersion(), { headers: { "Cache-Control": "no-store" } });
}
