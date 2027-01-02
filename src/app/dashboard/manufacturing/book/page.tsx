import Link from "next/link";
import type { ShopEntryKind } from "@prisma/client";

import { EntryList } from "@/components/dashboard/manufacturing/shop/EntryList";
import { PageHeader, Panel } from "@/components/dashboard/manufacturing/shop/Layout";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { entryInclude } from "@/lib/shopfloor/book";
import { liveVersion } from "@/lib/shopfloor/live";
import { LiveRefresh } from "@/components/work/LiveRefresh";

export const dynamic = "force-dynamic";

const VIEWS: Record<string, { label: string; kinds?: ShopEntryKind[] }> = {
  all: { label: "All" }, metal: { label: "Metal", kinds: ["METAL_GIVEN", "METAL_RETURNED", "BALANCE_SET"] }, castings: { label: "Castings came", kinds: ["CASTINGS_IN"] },
  work: { label: "Section work", kinds: ["WORK", "WORK_START"] }, bad: { label: "Bad pieces", kinds: ["REJECT"] }, assembly: { label: "Assembly", kinds: ["ASSEMBLY", "ASSEMBLY_START", "ASSEMBLY_ADD", "ASSEMBLY_DONE", "ASSEMBLY_BACK"] }, count: { label: "Counts", kinds: ["COUNT"] },
};
const PAGE = 50;

export default async function BookPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePagePermission("production.read");
  const version = await liveVersion();
  const sp = await searchParams;
  const view = typeof sp.view === "string" && Object.hasOwn(VIEWS, sp.view) ? sp.view : "all";
  const entryId = typeof sp.entry === "string" ? sp.entry : null;
  const page = Math.max(1, Math.trunc(Number(sp.page)) || 1);
  const where = entryId ? { id: entryId } : VIEWS[view].kinds ? { kind: { in: VIEWS[view].kinds } } : {};
  const [entries, total] = await Promise.all([
    prisma.shopEntry.findMany({ where, orderBy: [{ date: "desc" }, { createdAt: "desc" }], skip: (page - 1) * PAGE, take: PAGE, include: entryInclude }),
    prisma.shopEntry.count({ where }),
  ]);
  const link = (to: string, at = 1) => `/dashboard/manufacturing/book?view=${to}&page=${at}`;
  return (
    <div className="space-y-6">
      <LiveRefresh version={version} />
      <PageHeader title="Shop book" description="Every entry, newest first. A wrong entry can be undone." />
      <nav className="flex max-w-full flex-wrap gap-1 sm:w-fit sm:rounded-lg sm:bg-muted sm:p-1" aria-label="Kind of entry">{Object.entries(VIEWS).map(([key, { label }]) => <Button key={key} asChild size="sm" variant={key === view && !entryId ? "default" : "ghost"}><Link href={link(key)} aria-current={key === view && !entryId ? "page" : undefined}>{label}</Link></Button>)}</nav>
      <Panel><EntryList entries={entries} canWrite={hasPermission(user, "production.write")} /></Panel>
      {total > PAGE && <nav className="flex justify-between" aria-label="Pages">{page > 1 ? <Link className="underline" href={link(view, page - 1)}>Newer</Link> : <span />}{page * PAGE < total && <Link className="underline" href={link(view, page + 1)}>Older</Link>}</nav>}
    </div>
  );
}
