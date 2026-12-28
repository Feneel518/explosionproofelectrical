import { requirePagePermission } from "@/lib/check/permissions";
import { GmailInbox } from "@/components/dashboard/gmail/GmailInbox";
import { listGmailMessagesAction } from "@/lib/actions/dashboard/gmail/messageActions";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Gmail Sales Inbox" };
export const maxDuration = 180;

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ gmail?: string }> }) {
  await requirePagePermission("sales.read");
  // Sending the first page with the HTML saves a round trip; the browser loads it itself if this fails.
  const [{ gmail }, initial] = await Promise.all([searchParams, listGmailMessagesAction().catch(() => null)]);
  // The open conversation follows ?message= on the client, so opening mail never remounts the inbox.
  return <GmailInbox outcome={gmail} initial={initial} />;
}
