import Link from "next/link";

import { SectionBoard } from "@/components/dashboard/manufacturing/shop/SectionBoard";
import { Empty, PageHeader, Panel } from "@/components/dashboard/manufacturing/shop/Layout";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { istToday } from "@/lib/shopfloor/format";
import { emptyFloor, getCastings, getFloor, getLastTerms, getMetals } from "@/lib/shopfloor/queries";
import { getShopWorkers } from "@/lib/shopfloor/workers";

export const dynamic = "force-dynamic";

export default async function SectionsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { user } = await requirePagePermission("production.read");
  const { tab } = await searchParams;
  const [castings, floor, terms, metals, makers, workers] = await Promise.all([
    getCastings(), getFloor(), getLastTerms(), getMetals(), prisma.castingMaker.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }), getShopWorkers(),
  ]);
  const onFloor = castings.map((row) => ({ ...row, pieces: floor.get(row.id) ?? emptyFloor(), makerIds: makers.filter((maker) => terms.has(`${maker.id}:${row.id}`)).map((maker) => maker.id) })).filter((row) => Object.values(row.pieces).some((qty) => qty > 0));
  return (
    <div className="space-y-6">
      <PageHeader title="Sections" description="When work is done, press the button. The pieces move to the next place." />
      {onFloor.length ? <SectionBoard key={tab} tab={tab} castings={onFloor} makers={makers} metals={metals} workers={workers} today={istToday()} canWrite={hasPermission(user, "production.write")} /> : (
        <Panel><Empty><p>No castings on the floor yet. They appear here when castings come from the foundry.</p><div className="mt-5 flex flex-wrap justify-center gap-2"><Button asChild><Link href="/dashboard/manufacturing/foundry?receive=1">Castings came</Link></Button><Button asChild variant="outline"><Link href="/dashboard/manufacturing/castings">Count pieces already here</Link></Button></div></Empty></Panel>
      )}
    </div>
  );
}
