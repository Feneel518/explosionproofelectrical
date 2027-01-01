import Link from "next/link";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmt } from "@/lib/shopfloor/format";
import type { CastingPlacesRow } from "@/lib/shopfloor/queries";

const COLUMNS = [["work", "Machining & drilling"], ["paint", "Painting"], ["stock", "Ready to assemble"], ["assembly", "In assembly"], ["total", "Total"]] as const;

/** Every casting piece we have, including the ones that are not ready for assembly yet. */
export function CastingPlaces({ rows }: { rows: CastingPlacesRow[] }) {
  if (!rows.length) return null;
  return (
    <section className="rounded-xl border" aria-label="Castings by place">
      <div className="border-b px-4 py-3">
        <h2 className="font-semibold">Castings by place</h2>
        <p className="text-sm text-muted-foreground">Castings are added here as soon as you save “Castings came”. Pieces are ready to assemble once all their work is done.</p>
      </div>
      <Table>
        <TableHeader><TableRow><TableHead className="px-4 text-white">Casting</TableHead>{COLUMNS.map(([key, label]) => <TableHead key={key} className="px-4 text-right text-white">{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="px-4"><Link className="hover:underline" href={`/dashboard/casting-masters/${row.id}`}>{row.name}</Link></TableCell>
            {COLUMNS.map(([key]) => <TableCell key={key} className={`px-4 text-right tabular-nums ${key === "total" ? "font-semibold" : row[key] ? "" : "text-muted-foreground"}`}>{fmt(row[key])}</TableCell>)}
          </TableRow>
        ))}</TableBody>
      </Table>
    </section>
  );
}
