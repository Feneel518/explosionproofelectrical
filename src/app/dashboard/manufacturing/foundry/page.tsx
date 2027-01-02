import Link from "next/link";
import { Hand, PackageOpen, Plus } from "lucide-react";

import { Empty, PageHeader, Panel, Row, Rows } from "@/components/dashboard/manufacturing/shop/Layout";
import { MakerDialog, MetalMoveDialog } from "@/components/dashboard/manufacturing/shop/MetalForms";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { fmtKg, istToday } from "@/lib/shopfloor/format";
import { getMakerBalances, getMetals } from "@/lib/shopfloor/queries";
import { MAKER_LABEL } from "@/lib/shopfloor/rules";

export const dynamic = "force-dynamic";

// From before the shop book. Not in the menu, kept for past jobs and their pay.
const OLD_RECORDS = [
  { label: "Casting jobs", href: "/dashboard/manufacturing/casting-jobs", permission: "production.read" },
  { label: "Casting workers", href: "/dashboard/casting-workers", permission: "production.read" },
  { label: "Material ledger", href: "/dashboard/manufacturing/worker-ledger", permission: "production.read" },
  { label: "Casting payroll", href: "/dashboard/contractors/payouts?workforce=casting", permission: "accounts.read" },
] as const;

export default async function FoundryPage({ searchParams }: { searchParams: Promise<{ receive?: string }> }) {
  const { user } = await requirePagePermission("production.read");
  const { receive } = await searchParams;
  const [balances, metals, makers] = await Promise.all([getMakerBalances(), getMetals(), prisma.castingMaker.findMany({ orderBy: [{ isActive: "desc" }, { kind: "asc" }, { name: "asc" }] })]);
  const canWrite = hasPermission(user, "production.write");
  const today = istToday();
  return (
    <div className="space-y-6">
      <PageHeader title={receive ? "Who brought the castings?" : "Foundry and die holders"} description={receive ? "Press “Castings came” next to the name." : "Who makes castings for us, and how much of our metal each one has."}>
        {canWrite && <MakerDialog trigger={<Button variant={receive ? "outline" : "default"}><Plus />Add person or vendor</Button>} />}
      </PageHeader>
      <Panel>
        {makers.length ? <Rows>{makers.map((maker) => {
          const balance = balances.get(maker.id) ?? 0;
          const vendor = maker.kind === "VENDOR";
          return (
            <Row key={maker.id} className={maker.isActive ? undefined : "opacity-60"}
              title={<Link className="underline-offset-4 hover:underline" href={`/dashboard/manufacturing/foundry/${maker.id}`}>{maker.name}</Link>}
              note={`${MAKER_LABEL[maker.kind]}, ₹${Number(maker.defaultRate)} per ${maker.rateBasis === "KG" ? "kg" : "piece"}${maker.isActive ? "" : ", not working now"}`}
              figure={vendor ? "–" : <span className={balance < 0 ? "text-[#ffa6ad]" : undefined}>{fmtKg(Math.abs(balance))}</span>} figureNote={vendor ? "his own metal" : balance < 0 ? "we owe him" : "left with him"}
              actionsClass={receive ? "sm:w-40" : "sm:w-[23rem]"}
              actions={<>
                {canWrite && maker.isActive && <Button asChild variant={receive ? "default" : "outline"} className="h-11 flex-1 px-2 sm:flex-none sm:px-3"><Link href={`/dashboard/manufacturing/foundry/${maker.id}/receive`}><PackageOpen className="hidden sm:block" />Castings came</Link></Button>}
                {canWrite && maker.isActive && !vendor && !receive && <MetalMoveDialog mode="give" metals={metals} makers={[{ id: maker.id, name: maker.name, kind: maker.kind, balanceKg: balance }]} makerId={maker.id} today={today} trigger={<Button variant="outline" className="h-11 flex-1 px-2 sm:flex-none sm:px-3"><Hand className="hidden sm:block" />Give metal</Button>} />}
                {!receive && <Button asChild variant="ghost" className="h-11 px-2 sm:px-3"><Link href={`/dashboard/manufacturing/foundry/${maker.id}`}>Account</Link></Button>}
              </>} />
          );
        })}</Rows> : <Empty>Add your foundry men, die holders and casting vendors.</Empty>}
      </Panel>
      {!receive && (
        <nav aria-label="Old casting records" className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <span>Old records:</span>
          {OLD_RECORDS.filter((row) => hasPermission(user, row.permission)).map((row) => (
            <Link key={row.href} href={row.href} className="underline underline-offset-4 hover:text-foreground">{row.label}</Link>
          ))}
        </nav>
      )}
    </div>
  );
}
