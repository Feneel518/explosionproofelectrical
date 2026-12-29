"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { disconnectGmailAction, markAllGmailNotificationsReadAction, setGmailAutoPrepareAction, updateGmailFilterAction, type GmailMailbox } from "@/lib/actions/dashboard/gmail/inboxActions";
import { useGmailNotifications } from "./GmailNotificationsProvider";
import { gmailIconButton } from "./gmailUi";

type Run = (work: () => Promise<void>, message: string) => void;

function MailboxSettings({ mailbox, defaultQuery, open, pending, run }: { mailbox: GmailMailbox; defaultQuery: string; open: boolean; pending: boolean; run: Run }) {
  const [query, setQuery] = useState<string | null>(null);
  const id = `gmail-${mailbox.id}`;
  const disconnect = () => {
    if (!window.confirm(`Disconnect ${mailbox.email}? Its imported mail, notes and links are removed from this dashboard. Quotations and orders stay, and nothing changes in Gmail.`)) return;
    run(() => disconnectGmailAction(mailbox.id), `${mailbox.email} disconnected. Its stored email data and links were removed.`);
  };
  return <details open={open} className="rounded-lg border">
    <summary className="cursor-pointer px-4 py-3 text-sm"><span className="break-all font-medium">{mailbox.email}</span>{(mailbox.syncError || !mailbox.canSend) && <span className="ml-2 text-destructive">Needs attention</span>}</summary>
    <div className="flex flex-col gap-5 border-t p-4">
      {mailbox.syncError && <p role="status" className="text-sm text-destructive">{mailbox.syncError}</p>}
      {!mailbox.canSend && <p role="status" className="text-sm text-muted-foreground">Reconnect this mailbox and allow sending to reply and to email quotations from it.</p>}
      <div className="flex items-start gap-3">
        <Checkbox id={`${id}-prepare`} className="mt-1" checked={!!mailbox.autoPrepareDrafts} disabled={pending} aria-describedby={`${id}-prepare-help`}
          onCheckedChange={checked => run(() => setGmailAutoPrepareAction(checked === true, mailbox.id), checked === true ? "New enquiries and orders will be prepared automatically." : "Automatic drafts turned off.")} />
        <div className="flex flex-col gap-1"><label htmlFor={`${id}-prepare`} className="text-sm font-medium">Prepare drafts automatically</label>
          <p id={`${id}-prepare-help`} className="text-sm leading-6 text-muted-foreground">Reads new enquiries, purchase orders and their PDFs with the AI reader and matches the items to your products. This sends their contents to the AI service and uses AI credits, up to 100 emails a day. Nothing is finalized or sent to customers.</p></div>
      </div>
      <form className="flex flex-col gap-3" onSubmit={event => { event.preventDefault(); run(() => updateGmailFilterAction(mailbox.id, query ?? mailbox.searchQuery), "Mail import filter saved."); }}>
        <Field><FieldLabel htmlFor={`${id}-query`}>Email import rule</FieldLabel><Input id={`${id}-query`} value={query ?? mailbox.searchQuery} onChange={event => setQuery(event.target.value)} maxLength={1000} required disabled={pending} /><FieldDescription>Uses Gmail search syntax. Saving checks the last 30 days for matching emails. To import everything a mailbox receives, use in:inbox.</FieldDescription></Field>
        <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={pending}>Save import filter</Button><Button type="button" size="sm" variant="ghost" onClick={() => setQuery(defaultQuery)}>Use default</Button></div>
      </form>
      <div className="flex flex-wrap gap-2 border-t pt-4">
        <Button asChild size="sm" variant="outline"><a href={`/api/gmail/connect?mailbox=${mailbox.id}`}>Reconnect</a></Button>
        <Button size="sm" variant="outline" disabled={pending || !mailbox.unreadCount} onClick={() => run(() => markAllGmailNotificationsReadAction(mailbox.id), "Mail marked as read.")}>Mark all read</Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={disconnect}>Disconnect</Button>
      </div>
    </div>
  </details>;
}

export function GmailInboxSettings() {
  const { data, refresh } = useGmailNotifications();
  const [pending, startTransition] = useTransition();
  const run: Run = (work, message) => startTransition(async () => {
    try { await work(); await refresh(); toast.success(message); } catch { toast.error("Could not save mailbox settings. Please try again."); }
  });
  const mailboxes = data?.mailboxes ?? [];
  return <Dialog>
    <DialogTrigger asChild><button type="button" className={gmailIconButton} aria-label="Mailbox settings" title="Settings"><Settings /></button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Mailbox settings</DialogTitle><DialogDescription>Connect every Gmail or Google Workspace address that receives orders and enquiries.</DialogDescription></DialogHeader>
      <div className="flex flex-col gap-4">
        {data && mailboxes.length > 0 && <p className="text-sm leading-6 text-muted-foreground">{data.backgroundEnabled ? "Mail updates every five minutes, and every minute while the dashboard is open." : "Mail updates every minute while the dashboard is open."}</p>}
        {data && mailboxes.map(mailbox => <MailboxSettings key={mailbox.id} mailbox={mailbox} defaultQuery={data.defaultQuery} open={mailboxes.length === 1} pending={pending} run={run} />)}
        {data && !data.configured && <p className="text-sm text-destructive">Gmail needs to be configured on the server before connecting.</p>}
        {data?.configured && <div className="flex flex-col items-start gap-2">
          <Button asChild size="sm" variant={mailboxes.length ? "outline" : "default"}><a href="/api/gmail/connect"><Plus data-icon="inline-start" />{mailboxes.length ? "Add another mailbox" : "Connect Gmail"}</a></Button>
          {mailboxes.length > 0 && <p className="text-sm text-muted-foreground">On Google’s page, choose or sign in to the address you want to add. Mailboxes already connected stay connected.</p>}
        </div>}
      </div>
    </DialogContent>
  </Dialog>;
}
