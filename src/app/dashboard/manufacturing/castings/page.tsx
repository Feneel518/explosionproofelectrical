import Link from "next/link";
import { ArrowRight, Hash, Plus } from "lucide-react";

import { CastingMenu } from "@/components/dashboard/manufacturing/shop/CastingSetup";
import { Empty, PageHeader, Panel, Row } from "@/components/dashboard/manufacturing/shop/Layout";
import { ItemPicture, SearchList } from "@/components/dashboard/manufacturing/shop/ui";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { catalogItemTitle } from "@/lib/products/catalogNames";
import { prisma } from "@/lib/prisma/db";
import { fmt, fmtDay, istToday } from "@/lib/shopfloor/format";
import { emptyFloor, getCastings, getFloor, getInAssembly, getWeightHistory } from "@/lib/shopfloor/queries";
import { FLOOR_PLACES, weightChange } from "@/lib/shopfloor/rules";
import { liveVersion } from "@/lib/shopfloor/live";
import { LiveRefresh } from "@/components/work/LiveRefresh";

export const dynamic = "force-dynamic";

export default async function CastingsPage() {
  const { user } = await requirePagePermission("production.read");
  const version = await liveVersion();
  const [castings, history, floor, started, uses] = await Promise.all([
    getCastings(), getWeightHistory(), getFloor(), getInAssembly(),
    prisma.variantBomItem.findMany({ where: { castingMasterId: { not: null }, bom: { isActive: true } }, select: { castingMasterId: true, qtyPerUnit: true, bom: { select: { id: true, variantId: true, variant: { select: { variant: true, displayName: true, product: { select: { name: true, displayName: true } } } } } } } }),
  ]);
  const canWrite = hasPermission(user, "production.write");
  const today = istToday();
  const uncounted = castings.filter((row) => !floor.has(row.id)).length;
  const usedIn = Map.groupBy(uses, (row) => row.castingMasterId);
  return (
    <div className="space-y-6">
      <LiveRefresh version={version} />
      <PageHeader title="Castings" description="Weight of each lot, and every product that uses the casting.">
        {canWrite && <Button asChild variant="outline"><Link href="/dashboard/manufacturing/castings/count"><Hash />Count many</Link></Button>}
        {hasPermission(user, "master.write") && <Button asChild><Link href="/dashboard/casting-masters/new"><Plus />New casting</Link></Button>}
      </PageHeader>
      {canWrite && uncounted > 0 && (
        <Link href="/dashboard/manufacturing/castings/count?new=1" className="flex min-h-14 items-center gap-3 rounded-xl border border-[#ffd09b]/40 bg-[#ffd09b]/10 px-5 py-3 hover:bg-[#ffd09b]/15 focus-visible:outline-2 focus-visible:outline-ring">
          <Hash className="size-5 shrink-0 text-[#ffd09b]" aria-hidden="true" /><span className="flex-1"><span className="block font-medium">{uncounted === 1 ? "1 casting has" : `${uncounted} castings have`} no pieces entered yet</span><span className="block text-sm text-muted-foreground">Workers see a casting on their phones once its pieces are counted or received.</span></span><ArrowRight className="size-5 shrink-0" aria-hidden="true" />
        </Link>
      )}
      <Panel>
        {castings.length ? <SearchList label="Search casting or product" items={castings.map((casting) => {
          const pieces = floor.get(casting.id) ?? emptyFloor();
          const lots = history.get(casting.id) ?? [];
          const last = lots.at(-1);
          const usual = casting.standardWeightKg ?? lots.at(-2)?.perPiece ?? null;
          const change = last ? weightChange(last.perPiece, usual) : null;
          const products = usedIn.get(casting.id) ?? [];
          const pending = FLOOR_PLACES.reduce((sum, place) => sum + pieces[place], 0);
          return { id: casting.id, search: casting.search, row: (
            <Row picture={<ItemPicture name={casting.name} photoUrl={casting.photoUrl} />} title={<>{casting.name}{casting.hindi !== casting.name && <span lang="hi" className="block text-sm font-normal text-foreground/80">{casting.hindi}</span>}</>} note={!floor.has(casting.id) ? "No pieces entered yet" : `${fmt(pieces.STOCK)} ready to assemble${pending ? `, ${fmt(pending)} with work pending` : ""}${pieces.ASSEMBLY ? `, ${fmt(pieces.ASSEMBLY)} in assembly` : ""}`}
              figure={last ? `${fmt(last.perPiece)} kg` : "–"} figureNote={change && change.percent !== 0 ? <span className={change.alert ? "text-[#ffa6ad]" : undefined}>{Math.abs(change.percent)}% {change.percent > 0 ? "heavier" : "lighter"}</span> : "each, last lot"}
              actions={canWrite && <CastingMenu casting={casting} today={today} />}>
              <details className="mt-3 text-sm sm:pl-15">
                <summary className="w-fit cursor-pointer text-muted-foreground hover:text-foreground">Used in {products.length} {products.length === 1 ? "product" : "products"}, {lots.length} {lots.length === 1 ? "lot" : "lots"} weighed</summary>
                <div className="grid gap-8 pt-4 pb-2 lg:grid-cols-2">
                  <div className="space-y-2"><h3 className="font-medium">Products</h3>{products.length ? <ul className="space-y-1.5">{products.map((row) => <li key={row.bom.id}><Link href={`/dashboard/manufacturing/bom/${row.bom.id}/edit`} className="text-muted-foreground hover:text-foreground hover:underline">{catalogItemTitle(row.bom.variant.product, row.bom.variant)}{Number(row.qtyPerUnit) !== 1 && ` × ${row.qtyPerUnit}`}</Link>{started.has(row.bom.variantId) && <span className="tabular-nums">, {fmt(started.get(row.bom.variantId)!.qty)} in assembly</span>}</li>)}</ul> : <p className="text-muted-foreground">Not in any parts list yet.</p>}</div>
                  <div className="space-y-2"><h3 className="font-medium">Weight of one piece</h3>{last ? <><WeightChart lots={lots} usual={casting.standardWeightKg} /><p className="text-muted-foreground">Last lot from {last.maker}, {fmtDay(last.date)}{casting.standardWeightKg ? `. Usual weight ${fmt(casting.standardWeightKg)} kg` : ""}.</p></> : <p className="text-muted-foreground">Shows after the first lot arrives.</p>}</div>
                </div>
              </details>
            </Row>
          ) };
        })} /> : <Empty>Add each casting once, such as flood light cover or control body.</Empty>}
      </Panel>
    </div>
  );
}

/** Each lot's weight per piece as a line, with the usual weight dashed. */
function WeightChart({ lots, usual }: { lots: { date: string; perPiece: number; maker: string }[]; usual: number | null }) {
  const values = [...lots.map((lot) => lot.perPiece), ...(usual ? [usual] : [])];
  const middle = (Math.max(...values) + Math.min(...values)) / 2;
  const range = Math.max(Math.max(...values) - Math.min(...values), middle * 0.1);
  const y = (value: number) => 32 - ((value - middle) / range) * 44;
  const x = (index: number) => (lots.length === 1 ? 150 : 8 + (index / (lots.length - 1)) * 284);
  return (
    <svg viewBox="0 0 300 64" className="h-16 w-full" role="img" aria-label={`Weight per piece by lot: ${lots.map((lot) => `${fmt(lot.perPiece)} kg`).join(", ")}`}>
      {usual && <line x1="0" x2="300" y1={y(usual)} y2={y(usual)} stroke="currentColor" strokeOpacity=".5" strokeDasharray="4 4" />}
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={lots.map((lot, index) => `${x(index)},${y(lot.perPiece)}`).join(" ")} />
      {lots.map((lot, index) => <circle key={index} cx={x(index)} cy={y(lot.perPiece)} r="4" fill={weightChange(lot.perPiece, usual)?.alert ? "#ffa6ad" : "currentColor"}><title>{`${fmtDay(lot.date)}, ${lot.maker}: ${fmt(lot.perPiece)} kg`}</title></circle>)}
    </svg>
  );
}
