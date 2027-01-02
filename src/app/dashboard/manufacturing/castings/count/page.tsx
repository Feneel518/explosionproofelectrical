import Link from "next/link";

import { CountSheet } from "@/components/dashboard/manufacturing/shop/CountSheet";
import { PageHeader } from "@/components/dashboard/manufacturing/shop/Layout";
import { Button } from "@/components/ui/button";
import { requirePagePermission } from "@/lib/check/permissions";
import { istToday } from "@/lib/shopfloor/format";
import { getCastings, getCells } from "@/lib/shopfloor/queries";
import type { Place } from "@/lib/shopfloor/rules";

export const dynamic = "force-dynamic";

export default async function CountCastingsPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  await requirePagePermission("production.write");
  const onlyNew = (await searchParams).new === "1";
  const [all, cells] = await Promise.all([getCastings(), getCells()]);
  const castings = onlyNew ? all.filter((row) => !cells.has(row.id)) : all;
  const loose = (id: string, place: Place) => cells.get(id)?.find((cell) => cell.place === place && !cell.work)?.qty ?? 0;
  return (
    <div className="space-y-6">
      <PageHeader title={onlyNew ? "Castings not counted yet" : "Count castings"} description="Type how many are lying in stock. Do not include pieces in machining, drilling, painting or assembly. Leave a box empty to skip it.">
        <Button asChild variant="outline"><Link href={onlyNew ? "/dashboard/manufacturing/castings/count" : "/dashboard/manufacturing/castings"}>All castings</Link></Button>
      </PageHeader>
      <CountSheet today={istToday()} castings={castings.map(({ id, name, photoUrl, search, usedIn }) => ({ id, name, photoUrl, search, usedIn, here: { NEW: loose(id, "NEW"), DRILLED_PAINTED: loose(id, "DRILLED_PAINTED"), STOCK: loose(id, "STOCK") }, inSections: (cells.get(id) ?? []).reduce((sum, cell) => sum + (cell.work ? cell.qty : 0), 0) }))} />
    </div>
  );
}
