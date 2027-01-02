import Link from "next/link";

import { Empty, PageHeader, Panel, Row, Rows } from "@/components/dashboard/manufacturing/shop/Layout";
import { RejectActions } from "@/components/dashboard/manufacturing/shop/Rejects";
import { ItemPicture } from "@/components/dashboard/manufacturing/shop/ui";
import { Button } from "@/components/ui/button";
import { LiveRefresh } from "@/components/work/LiveRefresh";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { fmt, fmtDay } from "@/lib/shopfloor/format";
import { liveVersion } from "@/lib/shopfloor/live";
import { getCastings, getLastTerms, getMetals } from "@/lib/shopfloor/queries";
import { getWaitingRejects } from "@/lib/shopfloor/rejects";
import { cellLabel } from "@/lib/shopfloor/rules";

export const dynamic = "force-dynamic";

export default async function RejectsPage() {
  const { user } = await requirePagePermission("production.read");
  const version = await liveVersion();
  const [entries, castings, terms, metals, makers] = await Promise.all([
    getWaitingRejects(), getCastings(), getLastTerms(), getMetals(), prisma.castingMaker.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const canWrite = hasPermission(user, "production.write");
  return (
    <div className="space-y-6">
      <LiveRefresh version={version} />
      <PageHeader title="Bad pieces" description="Reported by workers from their phones. They are already out of the good pieces; say if they go back to the foundry or to scrap.">
        <Button asChild variant="outline"><Link href="/dashboard/manufacturing/book?view=bad">All bad pieces</Link></Button>
      </PageHeader>
      <Panel>
        {entries.length ? <Rows>{entries.map(({ id, createdAt, workerName, moves }) => {
          const [move] = moves, casting = castings.find((row) => row.id === move.castingMasterId);
          const name = casting?.name ?? move.rawMaterial?.companyItemName ?? "Casting", qty = moves.reduce((sum, row) => sum + Number(row.qty), 0);
          const makerIds = casting ? makers.filter((maker) => terms.has(`${maker.id}:${casting.id}`)).map((maker) => maker.id) : [];
          return (
            <Row key={id} picture={<ItemPicture name={name} photoUrl={casting?.photoUrl} className="size-20" />} title={name}
              note={<>{move.reason && <span className="font-medium text-[#ffa6ad]">{move.reason}. </span>}{[workerName, fmtDay(createdAt)].filter(Boolean).join(", ")}{move.fromPlace && `. ${cellLabel({ place: move.fromPlace, work: move.fromWork })}.`}</>}
              figure={fmt(qty)} figureNote="bad" actionsClass="flex-wrap sm:w-80 sm:flex-nowrap"
              actions={canWrite && <RejectActions row={{ entryId: id, name, qty, reason: move.reason, casting: move.castingMasterId ? { usualWeightKg: casting?.usualWeightKg ?? null, makerIds } : null }} makers={makers} metals={metals} />} />
          );
        })}</Rows> : <Empty>Nothing waiting. When a worker presses Reject on the phone, it shows here.</Empty>}
      </Panel>
    </div>
  );
}
