import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/check/permissions";

export default async function InventoryPage() {
  await requirePagePermission("inventory.read");
  redirect("/dashboard/inventory/stock");
}
