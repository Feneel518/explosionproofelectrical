"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { GmailInboxData } from "@/lib/actions/dashboard/gmail/inboxActions";
import { MailCache, mailRequest } from "./mailClient";

const GmailContext = createContext<{
  data: GmailInboxData | null; loading: boolean; error: string | null; refresh: (options?: { rescan?: boolean }) => Promise<void>;
  /** Re-reads counts and connection details without checking Gmail for new mail. */
  refreshState: () => Promise<void>; cache: MailCache;
} | null>(null);

export function GmailNotificationsProvider({ children, enabled = true }: { children: React.ReactNode; enabled?: boolean }) {
  const [data, setData] = useState<GmailInboxData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const refreshQueued = useRef<{ rescan?: boolean } | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const mounted = useRef(false);
  const [cache] = useState(() => new MailCache());
  const mailboxes = useRef<string | undefined>(undefined);
  const accept = useCallback((next: GmailInboxData) => {
    const connected = next.mailboxes.map(mailbox => mailbox.id).sort().join();
    if (mailboxes.current !== undefined && mailboxes.current !== connected) cache.clear();
    mailboxes.current = connected;
    setData(next);
    setError(next.syncError);
    setLoading(false);
  }, [cache]);
  const refreshState = useCallback(async () => {
    if (!enabled) return;
    try { const next = await mailRequest({ op: "inbox", sync: false }); if (mounted.current) accept(next); }
    catch { /* The next mail check reports connection problems. */ }
  }, [enabled, accept]);
  const refresh = useCallback(async function refreshInbox(options: { rescan?: boolean } = {}) {
    if (!enabled) return;
    if (busy.current) { refreshQueued.current = { rescan: options.rescan || refreshQueued.current?.rescan }; return; }
    busy.current = true;
    try {
      const next = await mailRequest({ op: "inbox", rescan: options.rescan });
      if (!mounted.current) return;
      const newMessages = seen.current ? next.notifications.filter((item) => !item.read && !seen.current!.has(item.id)) : [];
      seen.current = new Set(next.notifications.map((item) => item.id));
      accept(next);
      if (newMessages.length) toast.info(`${newMessages.length} new Gmail order or inquiry alert${newMessages.length === 1 ? "" : "s"}`, {
        id: "gmail-new-messages", description: newMessages[0].subject,
        action: { label: "View inbox", onClick: () => { window.location.href = "/dashboard/inbox"; } },
      });
    } catch {
      if (mounted.current) setError("Gmail notifications are temporarily unavailable. Please try again.");
    } finally {
      busy.current = false;
      if (mounted.current) setLoading(false);
      if (refreshQueued.current && mounted.current) {
        const nextOptions = refreshQueued.current;
        refreshQueued.current = null;
        await refreshInbox(nextOptions);
      }
    }
  }, [enabled, accept]);

  useEffect(() => {
    if (!enabled) return;
    mounted.current = true;
    const loadWhenVisible = () => { if (!document.hidden) void refresh(); };
    // Show what is already stored first; checking Gmail can take several seconds.
    if (!document.hidden) void refreshState();
    loadWhenVisible();
    const interval = window.setInterval(loadWhenVisible, 60_000);
    window.addEventListener("focus", loadWhenVisible);
    document.addEventListener("visibilitychange", loadWhenVisible);
    return () => {
      mounted.current = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", loadWhenVisible);
      document.removeEventListener("visibilitychange", loadWhenVisible);
    };
  }, [refresh, refreshState, enabled]);

  return <GmailContext.Provider value={{ data, loading, error, refresh, refreshState, cache }}>{children}</GmailContext.Provider>;
}

export function useGmailNotifications() {
  const context = useContext(GmailContext);
  if (!context) throw new Error("GmailNotificationsProvider is required");
  return context;
}
