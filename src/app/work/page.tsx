import { Link2Off } from "lucide-react";

import { WorkScreen } from "@/components/work/WorkScreen";
import { liveVersion } from "@/lib/shopfloor/live";
import { getWorker } from "@/lib/shopfloor/workerAccess";
import { getDoneToday, getWorkItems } from "@/lib/shopfloor/workerWork";

export const dynamic = "force-dynamic";

export default async function WorkPage() {
  const worker = await getWorker();
  if (!worker) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-8 text-center">
        <Link2Off className="size-16 text-[#6b7280]" aria-hidden="true" />
        <h1 className="text-2xl font-bold" lang="hi">ऑफिस से अपना लिंक लो</h1>
        <p className="text-lg text-[#4b5563]">Ask the office for your link, then open it on this phone.</p>
      </main>
    );
  }
  // Read first, so anything saved meanwhile is picked up by the next check.
  const version = await liveVersion();
  const [items, today] = await Promise.all([getWorkItems(worker.section), getDoneToday(worker)]);
  return <WorkScreen version={version} name={worker.name} section={worker.section} items={items} today={today} />;
}
