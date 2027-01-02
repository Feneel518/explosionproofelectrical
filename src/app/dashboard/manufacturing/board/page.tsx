import Link from "next/link";
import { PackageOpen } from "lucide-react";

import { Board } from "@/components/dashboard/manufacturing/shop/Board";
import { PageHeader } from "@/components/dashboard/manufacturing/shop/Layout";
import { RejectNotice } from "@/components/dashboard/manufacturing/shop/Rejects";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { istToday } from "@/lib/shopfloor/format";
import { getAssemblyJobs, getBuildables, getCastings, getCells, getLastTerms, getMetals } from "@/lib/shopfloor/queries";
import { countWaitingRejects } from "@/lib/shopfloor/rejects";
import { getShopWorkers } from "@/lib/shopfloor/workers";
import { liveVersion } from "@/lib/shopfloor/live";

export const dynamic = "force-dynamic";

export default async function BoardPage() {
  const { user } = await requirePagePermission("production.read");
  const version = await liveVersion();
  const [castings, cells, terms, metals, makers, workers, jobs, products, bad] = await Promise.all([
    getCastings(), getCells(), getLastTerms(), getMetals(), prisma.castingMaker.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }), getShopWorkers(), getAssemblyJobs(), getBuildables(), countWaitingRejects(),
  ]);
  const canWrite = hasPermission(user, "production.write");
  const onFloor = castings.map((row) => ({ ...row, cells: cells.get(row.id) ?? [], makerIds: makers.filter((maker) => terms.has(`${maker.id}:${row.id}`)).map((maker) => maker.id) })).filter((row) => row.cells.some((cell) => cell.qty > 0));
  return (
    <div className="space-y-4">
      <PageHeader title="Board" description="Every casting and where it is, from stock to assembly.">
        {canWrite && <Button asChild><Link href="/dashboard/manufacturing/foundry?receive=1"><PackageOpen />Castings came</Link></Button>}
      </PageHeader>
      <RejectNotice count={bad} />
      <Board version={version} castings={onFloor} jobs={jobs} products={products} makers={makers} metals={metals} workers={workers} today={istToday()} canWrite={canWrite} />
    </div>
  );
}
