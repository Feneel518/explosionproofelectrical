import Link from "next/link";
import { Hand, Plus, Truck } from "lucide-react";

import { Empty, PageHeader, Panel, Row, Rows } from "@/components/dashboard/manufacturing/shop/Layout";
import { MetalMenu, MetalMoveDialog, MetalSetupDialog } from "@/components/dashboard/manufacturing/shop/MetalForms";
import { ItemPicture } from "@/components/dashboard/manufacturing/shop/ui";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { formatFinancialDocumentNumber } from "@/lib/helpers/globalHelpers/financialYear";
import { prisma } from "@/lib/prisma/db";
import { fmtDay, fmtKg, istToday } from "@/lib/shopfloor/format";
import { getMakerBalances, getMetals } from "@/lib/shopfloor/queries";
import { billCheck, DEFAULT_BILL_TOLERANCE } from "@/lib/shopfloor/rules";

export const dynamic = "force-dynamic";

export default async function MetalPage() {
  const { user } = await requirePagePermission("production.read");
  const metals = await getMetals();
  const [balances, makers, receipts] = await Promise.all([
    getMakerBalances(),
    prisma.castingMaker.findMany({ where: { isActive: true, kind: { not: "VENDOR" } }, orderBy: { name: "asc" }, select: { id: true, name: true, kind: true } }),
    prisma.goodsReceiptNoteItem.findMany({
      where: { rawMaterialId: { in: metals.map((row) => row.id) }, grn: { status: "FINALIZED" } }, orderBy: { grn: { receivedAt: "desc" } }, take: 15,
      select: { id: true, rawMaterialId: true, title: true, qty: true, billQty: true, grn: { select: { id: true, grnNo: true, grnFy: true, receivedAt: true, supplierNameSnapshot: true } } },
    }),
  ]);
  const canWrite = hasPermission(user, "production.write");
  const today = istToday();
  const options = makers.map((maker) => ({ ...maker, balanceKg: balances.get(maker.id) ?? 0 }));
  return (
    <div className="space-y-6">
      <PageHeader title="Metal godown" description="Ingot and scrap in our godown, by weight.">
        {hasPermission(user, "inventory.read") && <Button asChild variant="outline"><Link href="/dashboard/purchase/grn"><Truck />Metal arrived</Link></Button>}
        {canWrite && <MetalSetupDialog trigger={<Button><Plus />Add a metal</Button>} />}
      </PageHeader>
      <Panel>
        {metals.length ? <Rows>{metals.map((metal) => (
          <Row key={metal.id} picture={<ItemPicture name={metal.name} />} title={metal.name} note={`${metal.jalanPercent}% jalan`} figure={fmtKg(metal.inStock)} figureNote="in godown" actions={canWrite && <>
            <MetalMoveDialog mode="give" metals={metals} makers={options} metalId={metal.id} today={today} trigger={<Button variant="outline" className="h-11 flex-1 px-4 sm:flex-none"><Hand />Give to foundry</Button>} />
            <MetalMenu metal={metal} today={today} />
          </>} />
        ))}</Rows> : <Empty>Add your ingot and scrap here. Set how much of each burns as jalan.</Empty>}
      </Panel>
      <Panel title="Metal received">
        {receipts.length ? <div className="p-2"><Table>
          <TableHeader className="[&_th]:text-muted-foreground"><TableRow><TableHead>Date</TableHead><TableHead>Metal</TableHead><TableHead>Supplier</TableHead><TableHead className="text-right">Bill weight</TableHead><TableHead className="text-right">Our weight</TableHead><TableHead className="pl-6">Check</TableHead></TableRow></TableHeader>
          <TableBody>{receipts.map((row) => {
            const check = billCheck(Number(row.qty), row.billQty == null ? null : Number(row.billQty), metals.find((metal) => metal.id === row.rawMaterialId)?.tolerancePercent ?? DEFAULT_BILL_TOLERANCE);
            return (
              <TableRow key={row.id}>
                <TableCell className="py-3">{fmtDay(row.grn.receivedAt)}</TableCell><TableCell>{row.title}</TableCell>
                <TableCell>{row.grn.supplierNameSnapshot ?? "–"}<Link className="block text-xs text-muted-foreground hover:underline" href={`/dashboard/purchase/grn/${row.grn.id}`}>GRN {formatFinancialDocumentNumber(row.grn.grnFy, row.grn.grnNo)}</Link></TableCell>
                <TableCell className="text-right tabular-nums">{row.billQty == null ? "–" : fmtKg(Number(row.billQty))}</TableCell><TableCell className="text-right tabular-nums">{fmtKg(Number(row.qty))}</TableCell>
                <TableCell className="pl-6">{!check ? <span className="text-muted-foreground">No bill weight</span> : <span className={check.within ? "text-[#88dfcb]" : "text-[#ffa6ad]"}>{check.within ? "OK" : "Outside limit"} ({check.percent > 0 ? "+" : ""}{check.percent}%)</span>}</TableCell>
              </TableRow>
            );
          })}</TableBody>
        </Table></div> : <Empty>Receive ingot and scrap through Goods received (GRN). Enter the bill weight there and it is checked against ours.</Empty>}
      </Panel>
    </div>
  );
}
