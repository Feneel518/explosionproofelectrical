import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Empty, PageHeader, Panel, Row, Rows } from "@/components/dashboard/manufacturing/shop/Layout";
import { ItemPicture, PrintButton } from "@/components/dashboard/manufacturing/shop/ui";
import { Button } from "@/components/ui/button";
import { LiveRefresh } from "@/components/work/LiveRefresh";
import { SECTION_WORDS } from "@/components/work/words";
import { requirePagePermission } from "@/lib/check/permissions";
import { fmt, istToday } from "@/lib/shopfloor/format";
import { dayWords, isMonth, monthWords } from "@/lib/shopfloor/history";
import { liveVersion } from "@/lib/shopfloor/live";
import { listWorkers } from "@/lib/shopfloor/workerAccess";
import { getWorkerHistory } from "@/lib/shopfloor/workerWork";

export const dynamic = "force-dynamic";

export default async function WorkerHistoryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string }> }) {
  await requirePagePermission("production.read");
  const [{ id }, { month: asked }] = await Promise.all([params, searchParams]);
  const version = await liveVersion();
  const worker = (await listWorkers()).find((row) => row.id === id);
  if (!worker) notFound();
  const { month, total, bad, days, before, after } = await getWorkerHistory(worker, isMonth(asked) ? asked : istToday().slice(0, 7));
  const arrow = (to: string | null, label: string, icon: React.ReactNode) => to
    ? <Button asChild size="icon" variant="outline" className="no-print size-11"><Link href={`/dashboard/manufacturing/workers/${id}?month=${to}`} aria-label={label}>{icon}</Link></Button>
    : <Button size="icon" variant="outline" className="no-print size-11" disabled aria-label={label}>{icon}</Button>;
  return (
    <div className="shop-bill space-y-6">
      <style>{`@media print { [data-slot="sidebar"], [data-slot="sidebar-inset"] > header, .no-print { display: none !important } body, .shop-bill, .shop-bill * { color: #000 !important; background: #fff !important; border-color: #999 !important } }`}</style>
      <LiveRefresh version={version} />
      <PageHeader title={worker.name} description={`${SECTION_WORDS[worker.section][1]}${worker.active ? "" : ", stopped"}. Everything entered from this worker's phone. Work taken back is left out.`} />
      <nav className="flex flex-wrap items-center gap-2" aria-label="Month">
        {arrow(before, "Earlier month with work", <ChevronLeft />)}
        <h2 className="min-w-36 text-center font-medium">{monthWords(month)[1]}</h2>
        {arrow(after, "Later month with work", <ChevronRight />)}
        <p className="ml-2 text-sm text-muted-foreground"><strong className="text-lg text-foreground tabular-nums">{fmt(total)}</strong> pieces on {days.length} {days.length === 1 ? "day" : "days"}{bad > 0 && <span className="text-[#ffa6ad]">, {fmt(bad)} rejected</span>}</p>
        {days.length > 0 && <div className="no-print ml-auto"><PrintButton label="Print" /></div>}
      </nav>
      {!days.length && <Panel><Empty>Nothing entered this month.</Empty></Panel>}
      {days.map((day) => (
        <Panel key={day.date} title={dayWords(day.date)[1]} action={<span className="font-semibold tabular-nums">{fmt(day.total)} pieces{day.bad > 0 && <span className="text-[#ffa6ad]">, {fmt(day.bad)} rejected</span>}</span>}>
          <Rows>{day.items.map((item) => (
            <Row key={`${item.section}:${item.key}:${item.bad}`} picture={<ItemPicture name={item.name} photoUrl={item.photoUrl} className="size-16" />} title={item.name} note={<>{item.hindi !== item.name && <span lang="hi">{item.hindi}, </span>}{SECTION_WORDS[item.section][1]}</>} figure={fmt(item.qty)} figureNote={item.bad ? <span className="text-[#ffa6ad]">rejected</span> : "pieces"} />
          ))}</Rows>
        </Panel>
      ))}
    </div>
  );
}
