import Link from "next/link";
import { CalendarDays, Plus } from "lucide-react";

import { Empty, PageHeader, Panel, Row, Rows } from "@/components/dashboard/manufacturing/shop/Layout";
import { WorkerDialog, WorkerLink, WorkerMenu } from "@/components/dashboard/manufacturing/shop/Workers";
import { Button } from "@/components/ui/button";
import { SECTION_WORDS } from "@/components/work/words";
import { requirePagePermission } from "@/lib/check/permissions";
import { fmt } from "@/lib/shopfloor/format";
import { listWorkers } from "@/lib/shopfloor/workerAccess";
import { getTodayTotals } from "@/lib/shopfloor/workerWork";
import { liveVersion } from "@/lib/shopfloor/live";
import { LiveRefresh } from "@/components/work/LiveRefresh";

export const dynamic = "force-dynamic";

export default async function WorkersPage() {
  // The links let people in, so only those who can enter work see them.
  await requirePagePermission("production.write");
  const version = await liveVersion();
  const workers = await listWorkers();
  const today = await getTodayTotals(workers.map((worker) => worker.id));
  return (
    <div className="space-y-6">
      <LiveRefresh version={version} />
      <PageHeader title="Workers' phones" description="Each worker opens their own link once. They see only their section, in Hindi and English, and enter how many are done.">
        <WorkerDialog trigger={<Button><Plus />Add worker</Button>} />
      </PageHeader>
      <Panel>
        {workers.length ? <Rows>{workers.map((worker) => (
          <Row key={worker.id} className={worker.active ? undefined : "opacity-60"} title={<Link href={`/dashboard/manufacturing/workers/${worker.id}`} className="underline-offset-4 hover:underline">{worker.name}</Link>} note={`${SECTION_WORDS[worker.section][1]}${worker.active ? "" : ", stopped"}`}
            figure={fmt(today.get(worker.id) ?? 0)} figureNote="pieces today" actionsClass="flex-wrap sm:w-[34rem] sm:flex-nowrap"
            actions={<><Button asChild variant="outline" className="h-11 basis-full sm:basis-auto"><Link href={`/dashboard/manufacturing/workers/${worker.id}`} aria-label={`What ${worker.name} has done`}><CalendarDays />History</Link></Button>{worker.active && <WorkerLink worker={worker} />}<WorkerMenu worker={worker} /></>} />
        ))}</Rows> : <Empty>Add your machining, drilling, painting and assembly people, then send each one their link.</Empty>}
      </Panel>
    </div>
  );
}
