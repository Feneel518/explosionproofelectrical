import { requirePagePermission as requirePermission } from "@/lib/check/permissions";
import { redirect } from "next/navigation";
import { FC } from "react";

import { createDraftInvoiceAction } from "@/lib/actions/dashboard/sales/invoice/createDraftInvoiceAction";
import { createOfflineDraftInvoiceAction } from "@/lib/actions/dashboard/sales/invoice/createOfflineDraftInvoiceAction";
import { parseInvoiceFirm } from "@/lib/invoices/firm";
import CreateInvoiceLauncher from "@/components/dashboard/sales/invoice/CreateInvoiceLauncher";

interface PageProps {
  searchParams: Promise<{
    orderId?: string;
    offline?: string;
    firm?: string;
  }>;
}

const page: FC<PageProps> = async ({ searchParams }) => {
  await requirePermission("accounts.write");
  const sp = await searchParams;
  const orderId = sp.orderId?.trim();
  const firm = parseInvoiceFirm(sp.firm);
  const offline = sp.offline?.trim() === "1";

  if (offline) {
    const res = await createOfflineDraftInvoiceAction(firm);
    if (res.ok) {
      redirect(`/dashboard/sales/invoices/${res.id}/edit`);
    }
  }

  if (orderId) {
    const res = await createDraftInvoiceAction(orderId, firm);

    if (res.ok) {
      redirect(`/dashboard/sales/invoices/${res.id}/edit`);
    }
  }

  return <CreateInvoiceLauncher initialOrderId={orderId ?? null} />;
};

export default page;
