"use server";

import { requirePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { DEFAULT_GMAIL_QUERY, GmailApiError, gmailCanSend, gmailIsConfigured } from "@/lib/gmail/google";
import { syncGmail } from "@/lib/gmail/sync";
import { z } from "zod";
import { countNeeds } from "@/lib/gmail/needs";
import { prepareRecentDrafts } from "@/lib/gmail/prepareDraft";
import { after } from "next/server";
import { loadGmailAlerts, type GmailAlertFilters } from "@/lib/gmail/alerts";
import { consumeSubmissionLimit, SubmissionLimitError } from "@/lib/security/submissionLimit";

function syncFailure(error: unknown) {
  return error instanceof GmailApiError || error instanceof SubmissionLimitError ? error.message
    : error instanceof Error && error.message === "too_many_messages" ? "Too many matching messages. Narrow your Gmail filter and try again."
    : "Could not sync Gmail. Please try again shortly.";
}

export async function getGmailInboxAction(options: GmailAlertFilters & { rescan?: boolean; sync?: boolean } = {}) {
  const { user } = await requirePermission("sales.write");
  let syncError: string | null = null;
  const failures = new Map<string, string>();
  const configured = gmailIsConfigured();
  if (configured && options.sync !== false) {
    try {
      const rescan = z.boolean().optional().parse(options.rescan) ?? false;
      if (rescan) await consumeSubmissionLimit("gmail-rescan", user.id, 3, 60);
      const mailboxes = await prisma.gmailConnection.findMany({ where: { userId: user.id }, select: { id: true } });
      // Each mailbox is checked on its own, so one with expired access never stops the others.
      await Promise.all(mailboxes.map(({ id }) => syncGmail(id, { rescan }).catch(error => { failures.set(id, syncFailure(error)); })));
    } catch (error) { syncError = syncFailure(error); }
  }
  const [connections, alerts, unread, unreadRows, needs] = await Promise.all([
    prisma.gmailConnection.findMany({ where: { userId: user.id }, orderBy: [{ email: "asc" }], select: { id: true, email: true, grantedScopes: true, searchQuery: true, lastSyncedAt: true, lastSyncError: true, lastSyncAttemptAt: true, autoPrepareDrafts: true } }),
    loadGmailAlerts(user.id, options),
    prisma.gmailNotification.groupBy({ by: ["connectionId"], where: { userId: user.id, readAt: null }, _count: { _all: true } }),
    prisma.gmailNotification.findMany({ where: { userId: user.id, readAt: null }, orderBy: [{ receivedAt: "desc" }, { id: "desc" }], take: 3,
      select: { id: true, connectionId: true, subject: true, sender: true, threadId: true, receivedAt: true } }),
    countNeeds(user.id),
  ]);
  const unreadByMailbox = new Map(unread.map(row => [row.connectionId, row._count._all]));
  const sum = (counts: Map<string, number>) => [...counts.values()].reduce((total, count) => total + count, 0);
  const mailboxes = connections.map(connection => ({
    id: connection.id, email: connection.email, searchQuery: connection.searchQuery, canSend: gmailCanSend(connection.grantedScopes), autoPrepareDrafts: connection.autoPrepareDrafts,
    lastSyncedAt: connection.lastSyncedAt?.toISOString() ?? null, lastSyncAttemptAt: connection.lastSyncAttemptAt?.toISOString() ?? null,
    syncError: failures.get(connection.id) ?? connection.lastSyncError,
    unreadCount: unreadByMailbox.get(connection.id) ?? 0, needs: { quotation: needs.quotation.get(connection.id) ?? 0, order: needs.order.get(connection.id) ?? 0 },
  }));
  // With several mailboxes, say which one has the problem.
  const problems = mailboxes.flatMap(mailbox => mailbox.syncError ? [mailboxes.length > 1 ? `${mailbox.email}: ${mailbox.syncError}` : mailbox.syncError] : []);
  return {
    configured, syncError: syncError || problems.join(" ") || null, backgroundEnabled: !!process.env.CRON_SECRET, defaultQuery: DEFAULT_GMAIL_QUERY,
    unreadCount: sum(unreadByMailbox), needs: { quotation: sum(needs.quotation), order: sum(needs.order) }, mailboxes,
    ...alerts,
    unreadPreview: unreadRows.map(item => ({ id: item.id, subject: item.subject, sender: item.sender, threadId: item.threadId, mailboxId: item.connectionId, receivedAt: item.receivedAt.toISOString() })),
  };
}

export type GmailInboxData = Awaited<ReturnType<typeof getGmailInboxAction>>;
export type GmailMailbox = GmailInboxData["mailboxes"][number];

export async function getGmailAlertsAction(filters: GmailAlertFilters = {}) {
  const { user } = await requirePermission("sales.read");
  return loadGmailAlerts(user.id, filters);
}

export async function markGmailNotificationReadAction(id: string) {
  const { user } = await requirePermission("sales.write");
  await prisma.gmailNotification.updateMany({
    where: { userId: user.id, id: z.string().uuid().parse(id), readAt: null }, data: { readAt: new Date() },
  });
}

export async function markAllGmailNotificationsReadAction(mailboxId?: string) {
  const { user } = await requirePermission("sales.write");
  const connectionId = z.string().uuid().optional().parse(mailboxId);
  await prisma.gmailNotification.updateMany({ where: { userId: user.id, ...(connectionId ? { connectionId } : {}), readAt: null }, data: { readAt: new Date() } });
}

export async function updateGmailFilterAction(mailboxId: string, query: string) {
  const { user } = await requirePermission("sales.write");
  const searchQuery = z.string().trim().min(1).max(1000).parse(query);
  await prisma.gmailConnection.update({ where: { id: z.string().uuid().parse(mailboxId), userId: user.id }, data: { searchQuery, lastSyncedAt: null, lastSyncAttemptAt: null, syncLeaseUntil: null } });
}

export async function disconnectGmailAction(mailboxId: string) {
  const { user } = await requirePermission("sales.write");
  // Only this mailbox and its mail are removed. Local deletion stops access immediately without revoking the site's Google sign-in grant.
  await prisma.gmailConnection.deleteMany({ where: { id: z.string().uuid().parse(mailboxId), userId: user.id } });
}

/** The owner decides for each mailbox whether its new enquiries and orders are read automatically. Without an id, this answers for the mailboxes not decided yet. */
export async function setGmailAutoPrepareAction(enabled: boolean, mailboxId?: string) {
  const { user } = await requirePermission("sales.write");
  const autoPrepareDrafts = z.boolean().parse(enabled);
  const id = z.string().uuid().optional().parse(mailboxId);
  const mailboxes = await prisma.gmailConnection.findMany({ where: { userId: user.id, ...(id ? { id } : { autoPrepareDrafts: null }) }, select: { id: true } });
  await prisma.gmailConnection.updateMany({ where: { userId: user.id, id: { in: mailboxes.map(mailbox => mailbox.id) } }, data: { autoPrepareDrafts } });
  // Start with the newest mail now; the five-minute mail check continues with the rest.
  if (autoPrepareDrafts) after(async () => { for (const mailbox of mailboxes) await prepareRecentDrafts(mailbox.id, { limit: 3, startBefore: Date.now() + 40_000 }).catch(() => undefined); });
}
