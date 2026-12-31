import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, Hand, PackageOpen } from "lucide-react";

import { EntryList } from "@/components/dashboard/manufacturing/shop/EntryList";
import { Empty, PageHeader, Panel } from "@/components/dashboard/manufacturing/shop/Layout";
import { MakerMenu, MetalMoveDialog } from "@/components/dashboard/manufacturing/shop/MetalForms";
import { PrintButton } from "@/components/dashboard/manufacturing/shop/ui";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { entryInclude } from "@/lib/shopfloor/book";
import { fmt, fmtKg, fmtRs, istToday } from "@/lib/shopfloor/format";
import { getMetals } from "@/lib/shopfloor/queries";
import { MAKER_LABEL } from "@/lib/shopfloor/rules";
import { makerStatement } from "@/lib/shopfloor/statement";

export const dynamic = "force-dynamic";

export default async function MakerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string }> }) {
  const { user } = await requirePagePermission("production.read");
  const { id } = await params;
  const { month: asked } = await searchParams;
  const row = await prisma.castingMaker.findUnique({ where: { id } });
  if (!row) notFound();
  const maker = { id: row.id, name: row.name, kind: row.kind, phone: row.phone, rateBasis: row.rateBasis, defaultRate: Number(row.defaultRate), isActive: row.isActive };
  const today = istToday();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked ?? "") && asked! <= today.slice(0, 7) ? asked! : today.slice(0, 7);
  const shift = (by: number) => { const [year, m] = month.split("-").map(Number); return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7); };
  const start = new Date(`${month}-01T00:00:00+05:30`), end = new Date(`${shift(1)}-01T00:00:00+05:30`);
  const [entries, metals] = await Promise.all([
    prisma.shopEntry.findMany({ where: { makerId: id }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], include: entryInclude }),
    getMetals(),
  ]);
  const { opening, given, jalan, returned, received, rejected, adjusted, closing, lines, total, balance } = makerStatement(entries, start, end);
  const monthEntries = entries.filter((entry) => entry.date >= start && entry.date < end);
  const canWrite = hasPermission(user, "production.write");
  const option = { id, name: maker.name, kind: maker.kind, balanceKg: balance };
  const vendor = maker.kind === "VENDOR";
  const monthName = start.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const nav = (to: string) => `/dashboard/manufacturing/foundry/${id}?month=${to}`;

  return (
    <div className="shop-bill space-y-6">
      <style>{`@media print { [data-slot="sidebar"], [data-slot="sidebar-inset"] > header, .no-print { display: none !important } body, .shop-bill, .shop-bill * { color: #000 !important; background: #fff !important; border-color: #999 !important } }`}</style>
      <PageHeader title={maker.name} description={<>{MAKER_LABEL[maker.kind]}, ₹{maker.defaultRate} per {maker.rateBasis === "KG" ? "kg" : "piece"}{maker.phone && `, ${maker.phone}`}{!vendor && <span className="mt-1 block">Our metal with him today: <strong className={`tabular-nums ${balance < 0 ? "text-[#ffa6ad]" : "text-foreground"}`}>{fmtKg(balance)}</strong></span>}</>}>
        {canWrite && <div className="no-print flex flex-wrap items-center gap-2">
          {!vendor && maker.isActive && <MetalMoveDialog mode="give" metals={metals} makers={[option]} makerId={id} today={today} trigger={<Button variant="outline"><Hand />Give metal</Button>} />}
          {maker.isActive && <Button asChild><Link href={`/dashboard/manufacturing/foundry/${id}/receive`}><PackageOpen />Castings came</Link></Button>}
          <MakerMenu maker={maker} metals={metals} balanceKg={balance} today={today} />
        </div>}
      </PageHeader>

      <nav className="flex items-center gap-2" aria-label="Month">
        <Button asChild size="icon" variant="outline" className="no-print"><Link href={nav(shift(-1))} aria-label="Previous month"><ChevronLeft /></Link></Button>
        <h2 className="min-w-36 text-center font-medium">{monthName}</h2>
        {month < today.slice(0, 7) && <Button asChild size="icon" variant="outline" className="no-print"><Link href={nav(shift(1))} aria-label="Next month"><ChevronRight /></Link></Button>}
        <div className="no-print ml-auto"><PrintButton /></div>
      </nav>

      {!vendor && (
        <Panel title="Metal account">
          <div className="grid gap-x-12 gap-y-6 p-5 lg:grid-cols-2">
            <dl className="text-sm">{([["Balance at start", opening], ["Metal given", given], ["Jalan burnt", -jalan], ["Metal returned", -returned], ["Good castings received", -received], ["Bad castings sent back later", rejected], ["Corrections", adjusted], ["Balance at end", closing]] as const).filter(([label, value]) => value !== 0 || label.startsWith("Balance")).map(([label, value]) => {
              const isBalance = label.startsWith("Balance");
              return <div key={label} className={`flex justify-between gap-4 border-b py-2.5 last:border-0 ${isBalance ? "font-semibold" : ""}`}><dt className={isBalance ? undefined : "text-muted-foreground"}>{label}</dt><dd className="tabular-nums">{value > 0 && !isBalance ? "+" : ""}{fmtKg(value)}</dd></div>;
            })}</dl>
            <MetalBar parts={[{ label: "Good castings", value: received - rejected, color: "bg-white/80" }, { label: "Jalan", value: jalan, color: "bg-primary" }, { label: "Still with him", value: Math.max(0, closing), color: "bg-white/25" }]} />
          </div>
        </Panel>
      )}

      <Panel title="Bill">
        {lines.length ? <div className="p-2"><Table>
          <TableHeader className="[&_th]:text-muted-foreground"><TableRow>{["Casting", "Pieces", "Weight", "Each", "Rate", "Work", "His metal", "Amount"].map((head, index) => <TableHead key={head} className={index ? "text-right" : undefined}>{head}</TableHead>)}</TableRow></TableHeader>
          <TableBody className="tabular-nums">{lines.map((line) => (
            <TableRow key={line.key} className={line.rejected ? "text-[#ffa6ad]" : undefined}>
              <TableCell className="py-3">{line.name}{line.rejected && " (bad, sent back)"}</TableCell>
              {[fmt(line.qty), line.weightKg ? fmtKg(line.weightKg) : "–", line.weightKg && line.qty ? `${fmt(line.weightKg / line.qty)} kg` : "–", `₹${line.rate}/${line.rateBasis === "KG" ? "kg" : "pc"}`, fmtRs(line.work), line.material ? fmtRs(line.material) : "–", fmtRs(line.amount)].map((text, index) => <TableCell key={index} className="text-right">{text}</TableCell>)}
            </TableRow>
          ))}</TableBody>
          <TableFooter className="bg-transparent"><TableRow className="font-semibold"><TableCell className="py-3" colSpan={7}>Total to pay for {monthName}</TableCell><TableCell className="text-right tabular-nums">{fmtRs(total)}</TableCell></TableRow></TableFooter>
        </Table></div> : <Empty>No castings received this month.</Empty>}
      </Panel>

      <Panel title="Entries" className="no-print"><EntryList entries={monthEntries} canWrite={canWrite} /></Panel>
    </div>
  );
}

function MetalBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const shown = parts.filter((part) => part.value > 0);
  if (!shown.length) return null;
  return (
    <div className="no-print space-y-5 lg:pt-3">
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">{shown.map((part) => <div key={part.label} className={`min-w-1 ${part.color}`} style={{ flexGrow: part.value, flexBasis: 0 }} />)}</div>
      <ul className="space-y-3 text-sm">{shown.map((part) => <li key={part.label} className="flex items-center gap-3"><span className={`size-2.5 rounded-full ${part.color}`} /><span className="text-muted-foreground">{part.label}</span><span className="ml-auto tabular-nums">{fmtKg(part.value)}</span></li>)}</ul>
    </div>
  );
}
