"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { addMarketingSubscriberAction, queueMarketingCampaignAction } from "@/lib/actions/dashboard/marketing/subscriptionActions";

export function RefreshMarketingCampaigns() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <Button variant="ghost" size="sm" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
    {pending ? "Refreshing…" : "Refresh"}
  </Button>;
}

export function MarketingEmailComposer({ recipientCount }: { recipientCount: number }) {
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [requestId, setRequestId] = useState<string>();
  const [confirmation, setConfirmation] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

  function send() {
    if (confirmation === null || pending) return;
    const id = requestId ?? crypto.randomUUID();
    setRequestId(id);
    startTransition(async () => {
      try {
        const result = await queueMarketingCampaignAction({ id, subject, message, expectedRecipients: confirmation });
        if (!result.ok) {
          toast.error(result.message);
          setConfirmation(null);
          router.refresh();
          return;
        }
        toast.success(result.message);
        setSubject("");
        setMessage("");
        setRequestId(undefined);
        setConfirmation(null);
        router.refresh();
      } catch {
        toast.error("Could not confirm the send. Try again to check the campaign.");
      }
    });
  }

  return <section aria-labelledby="compose-marketing-email" className="space-y-4 rounded-lg border bg-card p-5 sm:p-6">
    <div className="space-y-1">
      <h2 id="compose-marketing-email" className="font-semibold">Compose marketing email</h2>
      <p className="text-sm text-muted-foreground">{recipientCount.toLocaleString("en-IN")} opted-in {recipientCount === 1 ? "subscriber" : "subscribers"}</p>
    </div>
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); setConfirmation(recipientCount); }}>
      <div className="space-y-2">
        <Label htmlFor="marketing-subject">Subject</Label>
        <Input id="marketing-subject" value={subject} onChange={event => { setSubject(event.target.value); setRequestId(undefined); }} maxLength={200} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="marketing-message">Message</Label>
        <Textarea id="marketing-message" value={message} onChange={event => { setMessage(event.target.value); setRequestId(undefined); }} rows={9} maxLength={12_000} required />
      </div>
      <Button type="submit" disabled={!recipientCount || !subject.trim() || !message.trim() || pending}><Send data-icon="inline-start" />Review and send</Button>
    </form>
    <Dialog open={confirmation !== null} onOpenChange={open => { if (!open && !pending) setConfirmation(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send marketing email?</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            “{subject.trim()}” will be sent individually to {confirmation?.toLocaleString("en-IN")} opted-in {confirmation === 1 ? "subscriber" : "subscribers"}.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Keep editing</Button></DialogClose>
          <Button type="button" disabled={pending} onClick={send}>{pending ? "Queueing…" : "Send campaign"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}

export function AddMarketingSubscriber() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    startTransition(async () => {
      try {
        const result = await addMarketingSubscriberAction({ email: String(values.get("email") ?? ""), name: String(values.get("name") ?? ""), consent: values.get("consent") === "on" });
        if (!result.ok) { toast.error(result.message); return; }
        form.reset();
        router.refresh();
        toast.success(result.message);
      } catch {
        toast.error("Could not save the subscriber. Try again.");
      }
    });
  }

  return <form className="space-y-3 border-b p-4" onSubmit={submit}>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="subscriber-email">Email address</Label><Input id="subscriber-email" name="email" type="email" autoComplete="off" maxLength={254} required /></div>
      <div className="space-y-2"><Label htmlFor="subscriber-name">Name (optional)</Label><Input id="subscriber-name" name="name" maxLength={160} /></div>
    </div>
    <label className="flex items-start gap-2 text-sm"><input name="consent" type="checkbox" className="mt-0.5 size-4 accent-primary" required />This person opted in to marketing emails.</label>
    <Button type="submit" size="sm" variant="outline" disabled={pending}>{pending ? "Saving…" : "Add subscriber"}</Button>
  </form>;
}
