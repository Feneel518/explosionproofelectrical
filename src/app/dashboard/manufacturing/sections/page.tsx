import Link from "next/link";

import { AssemblyWork } from "@/components/dashboard/manufacturing/shop/AssemblyBoard";
import { SectionBoard } from "@/components/dashboard/manufacturing/shop/SectionBoard";
import { Empty, PageHeader } from "@/components/dashboard/manufacturing/shop/Layout";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { istToday } from "@/lib/shopfloor/format";
import { getAssemblyJobs, getBuildables, getCastings, getCells, getLastTerms, getMetals } from "@/lib/shopfloor/queries";
import { getShopWorkers } from "@/lib/shopfloor/workers";
import { liveVersion } from "@/lib/shopfloor/live";
import { LiveRefresh } from "@/components/work/LiveRefresh";

export const dynamic = "force-dynamic";

export default async function SectionsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { user } = await requirePagePermission("production.read");
  const version = await liveVersion();
  const { tab } = await searchParams;
  const [castings, floor, terms, metals, makers, workers, jobs, products] = await Promise.all([
    getCastings(), getCells(), getLastTerms(), getMetals(), prisma.castingMaker.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }), getShopWorkers(), getAssemblyJobs(), getBuildables(),
  ]);
  const canWrite = hasPermission(user, "production.write"), today = istToday();
  const onFloor = castings.map((row) => ({ ...row, cells: floor.get(row.id) ?? [], makerIds: makers.filter((maker) => terms.has(`${maker.id}:${row.id}`)).map((maker) => maker.id) })).filter((row) => row.cells.some((cell) => cell.qty > 0));
  return (
    <div className="space-y-6">
      <LiveRefresh version={version} />
      <PageHeader title="Sections" description="When work is done, press the button. The pieces move to the next place." />
      <SectionBoard key={tab} tab={tab} castings={onFloor} makers={makers} metals={metals} workers={workers} today={today} canWrite={canWrite}
        inAssembly={jobs.reduce((sum, job) => sum + job.qty, 0)} assembly={<AssemblyWork jobs={jobs} products={products} workers={workers} today={today} canWrite={canWrite} />}
        none={<Empty><p>No castings here yet. They appear when castings come from the foundry, or when you count the pieces you already have.</p><div className="mt-5 flex flex-wrap justify-center gap-2"><Button asChild><Link href="/dashboard/manufacturing/foundry?receive=1">Castings came</Link></Button><Button asChild variant="outline"><Link href="/dashboard/manufacturing/castings">Count pieces already here</Link></Button></div></Empty>} />
    </div>
  );
}
