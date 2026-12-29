import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/check/requireAuth";
import { hasPermission } from "@/lib/check/permissionPolicy";

export default async function PurchasingPage() {
  const { user } = await requireAuth();
  if (hasPermission(user, "purchase.read")) redirect("/dashboard/purchase/orders");
  if (hasPermission(user, "inventory.read")) redirect("/dashboard/purchase/grn");
  redirect("/dashboard?access=denied");
}
