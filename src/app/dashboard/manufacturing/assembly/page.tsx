import Link from "next/link";
import { Plus } from "lucide-react";

import { AssemblyBoard, DamagedPartDialog, InAssembly } from "@/components/dashboard/manufacturing/shop/AssemblyBoard";
import { Empty, PageHeader, Panel } from "@/components/dashboard/manufacturing/shop/Layout";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { istToday } from "@/lib/shopfloor/format";
import { getAssemblyJobs, getBuildables } from "@/lib/shopfloor/queries";
import { getShopWorkers } from "@/lib/shopfloor/workers";

export const dynamic = "force-dynamic";

export default async function AssemblyPage() {
  const { user } = await requirePagePermission("production.read");
  const [products, workers, jobs] = await Promise.all([getBuildables(), getShopWorkers(), getAssemblyJobs()]);
  const canWrite = hasPermission(user, "production.write");
  const today = istToday();
  const bought = [...new Map(products.flatMap((row) => row.parts).filter((part) => part.type === "RAW" && part.counted).map((part) => [part.id, part])).values()].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-6">
      <PageHeader title="Assembly" description="Start takes the parts out of stock. Press Finished when the pieces are ready to sell.">
        {canWrite && bought.length > 0 && <DamagedPartDialog parts={bought} today={today} />}
        {canWrite && <Button asChild><Link href="/dashboard/manufacturing/bom/new"><Plus />New parts list</Link></Button>}
      </PageHeader>
      {jobs.length > 0 && <InAssembly jobs={jobs} workers={workers} today={today} canWrite={canWrite} />}
      {products.length ? <AssemblyBoard products={products} workers={workers} today={today} canWrite={canWrite} /> : <Panel><Empty>Make a parts list for each product first. It says which castings and bought parts go into one piece.</Empty></Panel>}
    </div>
  );
}
