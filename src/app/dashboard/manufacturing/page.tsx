import Link from "next/link";
import { Boxes, Columns3, Drill, Factory, Hand, PackageCheck, PackageOpen, PaintRoller, Warehouse, Wrench } from "lucide-react";

import { EntryList } from "@/components/dashboard/manufacturing/shop/EntryList";
import { Empty, FlowStrip, PageHeader, Panel, Row, Rows } from "@/components/dashboard/manufacturing/shop/Layout";
import { MetalMoveDialog } from "@/components/dashboard/manufacturing/shop/MetalForms";
import { RejectNotice } from "@/components/dashboard/manufacturing/shop/Rejects";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { entryInclude } from "@/lib/shopfloor/book";
import { fmt, fmtKg, istToday } from "@/lib/shopfloor/format";
import { getAssemblyJobs, getBuildables, getFloor, getMakerBalances, getMetals } from "@/lib/shopfloor/queries";
import { countWaitingRejects } from "@/lib/shopfloor/rejects";
import { canMake, kg, WORK_PLACES, type Place } from "@/lib/shopfloor/rules";
import { liveVersion } from "@/lib/shopfloor/live";
import { LiveRefresh } from "@/components/work/LiveRefresh";

export const dynamic = "force-dynamic";

const BASE = "/dashboard/manufacturing";

export default async function ManufacturingPage() {
  const { user } = await requirePagePermission("production.read");
  const version = await liveVersion();
  const [metals, balances, makers, floor, products, entries, jobs, bad] = await Promise.all([
    getMetals(), getMakerBalances(), prisma.castingMaker.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, kind: true } }),
    getFloor(), getBuildables(), prisma.shopEntry.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 5, include: entryInclude }), getAssemblyJobs(), countWaitingRejects(),
  ]);
  const canWrite = hasPermission(user, "production.write");
  const pieces = [...floor.values()];
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const at = (...places: Place[]) => fmt(sum(pieces.flatMap((row) => places.map((place) => Math.max(0, row[place])))));
  const makerOptions = makers.map((maker) => ({ ...maker, balanceKg: balances.get(maker.id) ?? 0 }));
  const started = metals.length > 0 && makers.length > 0;
  const toMake = products.map((row) => ({ ...row, need: Math.max(0, row.ordered - row.finished - row.inAssembly), possible: canMake(row.parts) ?? Infinity })).filter((row) => row.need > 0);

  return (
    <div className="space-y-6">
      <LiveRefresh version={version} />
      <PageHeader title="Manufacturing" description="Where your material is right now, from metal to finished product.">
        <Button asChild variant="outline"><Link href={`${BASE}/board`}><Columns3 />Open board</Link></Button>
        {canWrite && makers.length > 0 && <>
          {metals.length > 0 && <MetalMoveDialog mode="give" metals={metals} makers={makerOptions.filter((maker) => maker.kind !== "VENDOR")} today={istToday()} trigger={<Button variant="outline"><Hand />Give metal</Button>} />}
          <Button asChild><Link href={`${BASE}/foundry?receive=1`}><PackageOpen />Castings came</Link></Button>
        </>}
      </PageHeader>

      <RejectNotice count={bad} />

      {!started && (
        <Panel title="Set up first">
          <Rows>
            <Row title="Add ingot and scrap" note="Set how much of each burns as jalan." actions={<Button asChild variant={metals.length ? "outline" : "default"}><Link href={`${BASE}/metal`}>{metals.length ? "Done, open" : "Add metal"}</Link></Button>} />
            <Row title="Add foundry men, die holders and vendors" note="With the rate you pay each one." actions={<Button asChild variant={makers.length || !metals.length ? "outline" : "default"}><Link href={`${BASE}/foundry`}>{makers.length ? "Done, open" : "Add people"}</Link></Button>} />
            <Row title="Check your castings" note="Say which work each one needs, and count what you have." actions={<Button asChild variant="outline"><Link href={`${BASE}/castings`}>Open</Link></Button>} />
          </Rows>
        </Panel>
      )}

      <FlowStrip steps={[
        { href: `${BASE}/metal`, icon: Warehouse, label: "Metal godown", value: fmtKg(kg(sum(metals.map((row) => row.inStock)))), note: "Ingot and scrap" },
        { href: `${BASE}/foundry`, icon: Factory, label: "With foundry", value: fmtKg(kg(sum(makerOptions.map((row) => Math.max(0, row.balanceKg))))), note: "Castings still to come" },
        { href: `${BASE}/board`, icon: Drill, label: "Machining and drilling", value: at(...WORK_PLACES), note: "Pieces waiting" },
        { href: `${BASE}/board`, icon: PaintRoller, label: "Painting", value: at("PAINT"), note: "Pieces waiting" },
        { href: `${BASE}/board`, icon: Boxes, label: "Casting stock", value: at("STOCK"), note: "Ready for assembly" },
        { href: `${BASE}/assembly`, icon: Wrench, label: "In assembly", value: fmt(sum(jobs.map((row) => row.qty))), note: "Products being made" },
        { href: `${BASE}/assembly`, icon: PackageCheck, label: "Ready to sell", value: fmt(sum(products.map((row) => Math.max(0, row.finished)))), note: "Finished products" },
      ]} />

      <div className="grid items-start gap-6 2xl:grid-cols-2">
        <Panel title="To make for orders" action={<Button asChild size="sm" variant="ghost"><Link href={`${BASE}/assembly`}>Open assembly</Link></Button>}>
          {toMake.length ? <Rows>{toMake.slice(0, 5).map((row) => (
            <Row key={row.variantId} title={row.title} note={<span className={row.possible < row.need ? "text-[#ffd09b]" : undefined}>{row.possible >= row.need ? "All parts ready" : row.possible ? `Parts ready for ${fmt(row.possible)}` : "Parts are short"}</span>} figure={fmt(row.need)} figureNote="to make" />
          ))}</Rows> : <Empty>{products.length ? "Nothing pending." : "Products appear here once they have a parts list."}</Empty>}
        </Panel>
        <Panel title="Recent entries" action={<Button asChild size="sm" variant="ghost"><Link href={`${BASE}/book`}>See all</Link></Button>}>
          <EntryList entries={entries} canWrite={canWrite} />
        </Panel>
      </div>
    </div>
  );
}
