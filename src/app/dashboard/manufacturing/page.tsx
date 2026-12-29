import Link from "next/link";
import { requirePagePermission } from "@/lib/check/permissions";
import { hasPermission, type Permission } from "@/lib/check/permissionPolicy";

const steps: { title: string; description: string; href: string; permission: Permission }[] = [
  { title: "Purchase orders", description: "Order ingot and components and see what is still to be received.", href: "/dashboard/purchase/orders", permission: "purchase.read" },
  { title: "Goods received (GRN)", description: "Post the actual quantity received into stock.", href: "/dashboard/purchase/grn", permission: "inventory.read" },
  { title: "Casting jobs", description: "Issue metal, receive raw castings, and review weight outstanding by job.", href: "/dashboard/manufacturing/casting-jobs", permission: "production.read" },
  { title: "Casting masters", description: "Set up the stock codes for castings used across fittings.", href: "/dashboard/casting-masters", permission: "master.read" },
  { title: "Stock summary", description: "Check stock of materials, castings, and product variants.", href: "/dashboard/inventory/stock", permission: "inventory.read" },
  { title: "Bill of materials (BOM)", description: "Set the casting and components required for each fitting.", href: "/dashboard/manufacturing/bom", permission: "production.read" },
  { title: "Production planning", description: "Review pending orders and the materials required to fill them.", href: "/dashboard/manufacturing/planning", permission: "production.read" },
  { title: "Material issues", description: "Record internal issues and direct sales of items in the raw-material master.", href: "/dashboard/manufacturing/material-issues", permission: "inventory.read" },
  { title: "Delivery challans", description: "Dispatch stock linked to a catalog variant.", href: "/dashboard/sales/delivery-challans", permission: "sales.read" },
];

export default async function ManufacturingPage() {
  const { user } = await requirePagePermission("production.read");

  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Manufacturing workflow</h1>
        <p className="text-sm text-muted-foreground">Open the dashboard steps for receiving materials, casting, and planning fittings.</p>
      </header>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {steps.filter((step) => hasPermission(user, step.permission)).map((step) => (
          <li key={step.href} className="space-y-1 rounded-lg border bg-card p-4 text-card-foreground">
            <Link className="font-semibold text-primary underline-offset-4 hover:underline" href={step.href}>{step.title}</Link>
            <p className="text-sm text-muted-foreground">{step.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
