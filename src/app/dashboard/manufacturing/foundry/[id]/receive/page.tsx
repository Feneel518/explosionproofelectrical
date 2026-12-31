import { notFound } from "next/navigation";

import { PageHeader } from "@/components/dashboard/manufacturing/shop/Layout";
import { ReceiveCastings } from "@/components/dashboard/manufacturing/shop/ReceiveCastings";
import { requirePagePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { istToday } from "@/lib/shopfloor/format";
import { getCastings, getLastTerms, getMakerBalances } from "@/lib/shopfloor/queries";

export const dynamic = "force-dynamic";

export default async function ReceivePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission("production.write");
  const { id } = await params;
  const maker = await prisma.castingMaker.findFirst({ where: { id, isActive: true }, select: { id: true, name: true, kind: true, phone: true, rateBasis: true, defaultRate: true, isActive: true } });
  if (!maker) notFound();
  const [castings, terms, balances] = await Promise.all([getCastings(), getLastTerms(prisma, { makerId: id }), getMakerBalances()]);
  const byCasting = Object.fromEntries([...terms].map(([key, value]) => [key.slice(id.length + 1), value]));
  // Castings he has made before come first.
  castings.sort((a, b) => Number(b.id in byCasting) - Number(a.id in byCasting));
  return (
    <div className="space-y-6">
      <PageHeader title={`Castings from ${maker.name}`} description="Check, count and weigh each kind of casting." />
      <ReceiveCastings maker={{ ...maker, defaultRate: Number(maker.defaultRate) }} balanceKg={balances.get(id) ?? 0} castings={castings} terms={byCasting} today={istToday()} />
    </div>
  );
}
