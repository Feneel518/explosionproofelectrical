"use client";
import * as React from "react";
import { useRouter } from "nextjs-toploader/app";
import { Ban, Mail, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cancelPurchaseOrderAction, createGrnFromPurchaseOrderAction, sendPurchaseOrderAction, revokePurchaseOrderShareAction } from "@/lib/actions/dashboard/purchase/order/purchaseOrderActions";

export default function PurchaseOrderActions({ id, status, supplierEmail, canManageOrder, canReceive, hasDraftGrn }: {
  id: string;
  status: string;
  supplierEmail?: string | null;
  canManageOrder: boolean;
  canReceive: boolean;
  hasDraftGrn: boolean;
}) {
  const router = useRouter(); const [email, setEmail] = React.useState(supplierEmail ?? ""); const [message, setMessage] = React.useState(""); const [busy, setBusy] = React.useState(false); const [open, setOpen] = React.useState(false);
  async function send() { setBusy(true); const res = await sendPurchaseOrderAction(id, email, message); setBusy(false); if (!res.ok) return toast.error(res.message); toast.success("Purchase order emailed"); setOpen(false); router.refresh(); }
  async function createGrn() {
    setBusy(true);
    try {
      const res = await createGrnFromPurchaseOrderAction(id);
      if (!res.ok) return toast.error(res.message);
      toast.success(res.existing ? "Opened existing GRN draft" : "GRN draft created. Enter the actual quantity received.");
      router.push(`/dashboard/purchase/grn/${res.id}/edit`);
    } catch {
      toast.error("Could not open the GRN draft. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function cancel() { if (!confirm("Cancel this purchase order? This cannot be undone.")) return; setBusy(true); const res = await cancelPurchaseOrderAction(id); setBusy(false); if (!res.ok) return toast.error(res.message); toast.success("Purchase order cancelled"); router.refresh(); }
  async function revoke() { setBusy(true); try { await revokePurchaseOrderShareAction(id); toast.success("Supplier link disabled"); router.refresh(); } catch { toast.error("Could not disable the supplier link. Try again."); } finally { setBusy(false); } }
  if (status === "DRAFT" || status === "CANCELLED") return null;

  return (
    <div className="flex flex-wrap gap-2">
      {canReceive && (
        <Button variant="outline" disabled={busy} onClick={createGrn}>
          <PackageCheck className="mr-2 h-4 w-4" />{hasDraftGrn ? "Continue GRN" : "Create GRN"}
        </Button>
      )}
      {canManageOrder && (
        <>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><Mail className="mr-2 h-4 w-4" />{status === "SENT" ? "Send again" : "Send to vendor"}</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Email purchase order</DialogTitle>
                <DialogDescription>The email includes the order and a private link valid for seven days. Sending again replaces the previous link.</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2"><Label>Recipient email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
                <div className="space-y-2"><Label>Message (optional)</Label><Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Please confirm acceptance and delivery date." /></div>
              </div>
              <DialogFooter><Button disabled={busy} onClick={send}>Send email</Button></DialogFooter>
            </DialogContent>
          </Dialog>
          <Button variant="outline" disabled={busy} onClick={revoke}>Disable supplier link</Button>
          <Button variant="destructive" disabled={busy} onClick={cancel}><Ban className="mr-2 h-4 w-4" />Cancel</Button>
        </>
      )}
    </div>
  );
}
