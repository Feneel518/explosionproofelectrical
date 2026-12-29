"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  AtSign, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, EllipsisVertical, FilePlus2, FileText, Inbox, Keyboard, Link2Off, Mail, MailOpen, Menu, Paperclip,
  Moon, Pencil, RotateCw, Search, Sun, ShoppingBag, ShoppingCart, SlidersHorizontal, Star, Tag, X,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { updateGmailMessagesAction, type GmailBulkPatch, type InboxFilters, type InboxPageData } from "@/lib/actions/dashboard/gmail/messageActions";
import { mailCategories, mailCategoryLabels, type MailCategory } from "@/lib/gmail/category";
import { createSalesDraftFromGmailAction } from "@/lib/actions/dashboard/gmail/salesLinksActions";
import { markAllGmailNotificationsReadAction, setGmailAutoPrepareAction } from "@/lib/actions/dashboard/gmail/inboxActions";
import { useGmailNotifications } from "./GmailNotificationsProvider";
import { mailRequest, patchPage } from "./mailClient";
import { GmailInboxSettings } from "./GmailInboxSettings";
import { GmailConversationPane } from "./GmailConversationPane";
import { InboxSelect } from "./GmailInboxControls";
import { ComposeWindow, newDraft, sendWithUndo, type ComposeDraft } from "./GmailComposer";
import { categoryColor, CategoryTag, gmailControls, gmailIconButton, gmailMenu, ignoreShortcut, listDate, MailAvatar, MailLabel, mailPalette, mailboxName, senderParts, statusLabel, statusTone, type MailTheme } from "./gmailUi";

type View = "ALL" | "STARRED" | "UNREAD" | "NEEDS_QUOTATION" | "NEEDS_ORDER" | "QUOTATION" | "ORDER";
type Row = InboxPageData["messages"][number];
const initialFilters: InboxFilters = { mailbox: "ALL", search: "", sender: "", read: "ALL", status: "ALL", attachment: false, starred: false, linked: "ALL", salesView: "ALL", category: "ALL", needs: "ALL", from: "", to: "", page: 1 };
const views: { id: View; label: string; icon: typeof Inbox; empty: string }[] = [
  { id: "ALL", label: "Inbox", icon: Inbox, empty: "Your inbox is empty. Customer orders and enquiries appear here when mail is checked." },
  { id: "STARRED", label: "Starred", icon: Star, empty: "No starred messages. Stars let you give messages a special status to make them easier to find." },
  { id: "UNREAD", label: "Unread", icon: Mail, empty: "No unread messages. You’re all caught up." },
  { id: "NEEDS_QUOTATION", label: "Needs quotation", icon: FilePlus2, empty: "Nothing is waiting for a quotation. Enquiries from the last 30 days without a quotation appear here." },
  { id: "NEEDS_ORDER", label: "Needs order", icon: ShoppingBag, empty: "Nothing is waiting for a sales order. Purchase orders from the last 30 days without an order appear here." },
  { id: "QUOTATION", label: "Quotations", icon: FileText, empty: "No quotation conversations yet. Enquiries, RFQs and mail linked to a quotation appear here." },
  { id: "ORDER", label: "Sales orders", icon: ShoppingCart, empty: "No sales-order conversations yet. Purchase orders and mail linked to an order appear here." },
];
const viewFilters = (view: View, mailbox: InboxFilters["mailbox"]): InboxFilters => ({ ...initialFilters, mailbox, read: view === "UNREAD" ? "UNREAD" : "ALL", starred: view === "STARRED", salesView: view === "QUOTATION" || view === "ORDER" ? view : "ALL", needs: view === "NEEDS_QUOTATION" ? "QUOTATION" : view === "NEEDS_ORDER" ? "ORDER" : "ALL" });
// One key per distinct list, whatever order the filters were set in.
const listKey = (filters: InboxFilters) => JSON.stringify({ ...initialFilters, ...filters });
const viewOf = (filters: InboxFilters): View => filters.starred ? "STARRED" : filters.read === "UNREAD" ? "UNREAD" : filters.needs === "QUOTATION" ? "NEEDS_QUOTATION" : filters.needs === "ORDER" ? "NEEDS_ORDER" : (filters.salesView as View) || "ALL";
const shortcuts: [string, string][] = [
  ["c", "Compose"], ["/", "Search mail"], ["j / k", "Older / newer conversation"], ["o or Enter", "Open conversation"], ["u", "Back to the list"],
  ["x", "Select conversation"], ["s", "Star or unstar"], ["e", "Mark as done"], ["Shift + i", "Mark as read"], ["Shift + u", "Mark as unread"],
  ["r", "Reply"], ["a", "Reply all"], ["f", "Forward"], ["Ctrl + Enter", "Send"], ["?", "Show keyboard shortcuts"],
];

function MailCheckbox({ checked, indeterminate, label, onChange }: { checked: boolean; indeterminate?: boolean; label: string; onChange: (checked: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = !!indeterminate; }, [indeterminate]);
  return <label className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-(--gm-text)/8" onClick={event => event.stopPropagation()}>
    <input ref={ref} type="checkbox" aria-label={label} checked={checked} onChange={event => onChange(event.target.checked)} className="size-[15px] cursor-pointer accent-(--gm-primary)" />
  </label>;
}

function StarButton({ starred, onToggle }: { starred: boolean; onToggle: () => void }) {
  return <button type="button" aria-pressed={starred} aria-label={starred ? "Starred" : "Not starred"} title={starred ? "Starred" : "Not starred"} onClick={event => { event.stopPropagation(); onToggle(); }}
    className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--gm-muted) hover:bg-(--gm-text)/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary)">
    <Star className={cn("size-[18px]", starred ? "fill-[#fbbc04] text-[#fbbc04]" : "text-(--gm-muted)/70 group-hover:text-(--gm-muted)")} />
  </button>;
}

function NavItem({ icon: Icon, label, active, count, collapsed, onClick, tone }: { icon: typeof Inbox; label: string; active: boolean; count?: number; collapsed: boolean; onClick: () => void; tone?: string }) {
  return <button type="button" onClick={onClick} aria-current={active ? "page" : undefined} title={collapsed ? label : undefined}
    className={cn("flex h-8 w-full items-center gap-4 rounded-full pr-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary)",
      collapsed ? "mx-auto size-8 justify-center px-0 pr-0" : "rounded-l-none pl-[26px]",
      active ? "bg-(--gm-active) font-bold text-(--gm-compose-text)" : "text-(--gm-text) hover:bg-(--gm-text)/6")}>
    <Icon className="size-5 shrink-0" style={tone ? { color: tone, fill: tone } : undefined} aria-hidden="true" />
    {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
    {!collapsed && !!count && <span className="text-xs font-bold tabular-nums">{count.toLocaleString("en-IN")}</span>}
  </button>;
}

export function GmailInbox({ outcome, initial = null }: { outcome?: string; initial?: InboxPageData | null }) {
  const params = useSearchParams();
  const router = useRouter();
  const openId = params.get("message");
  const { data, loading: connectionLoading, error: syncError, refresh, refreshState, cache } = useGmailNotifications();
  const [filters, setFilters] = useState<InboxFilters>(initialFilters);
  const [shown, setShown] = useState<{ key: string; page: InboxPageData } | null>(() => initial ? { key: listKey(initialFilters), page: initial } : null);
  const page = shown?.page ?? null;
  const [fetching, setFetching] = useState(!initial);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState(-1);
  const [navCollapsed, setNavCollapsed] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [advanced, setAdvanced] = useState<InboxFilters | null>(null);
  const [drafts, setDrafts] = useState<ComposeDraft[]>([]);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [height, setHeight] = useState<number>();
  const [theme, setTheme] = useState<MailTheme>("light");
  const [pending, startTransition] = useTransition();
  const [checking, startCheck] = useTransition();
  // Counts local changes, so a list requested before a change can never undo it on screen.
  const edits = useRef(0);
  const saving = useRef(0);
  const useInitial = useRef(!!initial);
  const unreadOpened = useRef(true);
  const openIdRef = useRef(openId);
  const root = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const pushed = useRef(false);
  const messagesRef = useRef<Row[]>([]);
  const pendingOpen = useRef<"first" | "last" | null>(null);

  const mailboxes = useMemo(() => data?.mailboxes ?? [], [data?.mailboxes]);
  const several = mailboxes.length > 1;
  const mailboxFilter = filters.mailbox ?? "ALL";
  const currentMailbox = mailboxes.find(mailbox => mailbox.id === mailboxFilter);
  // Counts and times follow the chosen mailbox, or all of them.
  const inView = currentMailbox ? [currentMailbox] : mailboxes;
  const connected = mailboxes.length > 0;
  const unreadCount = currentMailbox?.unreadCount ?? data?.unreadCount;
  const needs = currentMailbox?.needs ?? data?.needs;
  const undecided = mailboxes.filter(mailbox => mailbox.autoPrepareDrafts === null);
  const lastChecked = inView.some(mailbox => !mailbox.lastSyncedAt) ? null : inView.map(mailbox => mailbox.lastSyncedAt!).sort()[0] ?? null;
  const messages = useMemo(() => page?.messages ?? [], [page]);
  const pageSize = page?.pageSize || 30;
  const currentPage = filters.page || 1;
  const totalPages = Math.max(1, Math.ceil((page?.total || 0) / pageSize));
  const view = viewOf(filters);
  const filterChips: { key: string; label: string; clear: Partial<InboxFilters> }[] = [
    filters.sender ? { key: "sender", label: `From: ${filters.sender}`, clear: { sender: "" } } : null,
    filters.from || filters.to ? { key: "date", label: filters.from && filters.to ? `${filters.from} – ${filters.to}` : filters.from ? `After ${filters.from}` : `Before ${filters.to}`, clear: { from: "", to: "" } } : null,
    filters.status !== "ALL" ? { key: "status", label: statusLabel[filters.status as keyof typeof statusLabel], clear: { status: "ALL" as const } } : null,
    filters.category && filters.category !== "ALL" ? { key: "category", label: `Tag: ${mailCategoryLabels[filters.category]}`, clear: { category: "ALL" as const } } : null,
    filters.linked !== "ALL" ? { key: "linked", label: filters.linked === "LINKED" ? "Linked to sales" : "Not linked yet", clear: { linked: "ALL" as const } } : null,
    filters.attachment ? { key: "attachment", label: "Has attachment", clear: { attachment: false } } : null,
  ].filter((chip): chip is NonNullable<typeof chip> => !!chip);
  const hasFilters = !!filters.search || filterChips.length > 0;

  const filtersKey = listKey(filters);
  // Only an outdated list is dimmed; background updates of the same list are invisible.
  const loading = fetching && shown?.key !== filtersKey;
  const reload = useCallback(() => { edits.current++; setRevision(value => value + 1); void refreshState(); }, [refreshState]);
  const change = (patch: Partial<InboxFilters>) => { setSelected(new Set()); setCursor(-1); setFilters(previous => ({ ...previous, ...patch, page: 1 })); };
  const patchRows = useCallback((ids: string[], patch: GmailBulkPatch) => {
    edits.current++;
    cache.patch(ids, patch);
    setShown(current => current ? { ...current, page: patchPage(current.page, ids, patch) } : current);
  }, [cache]);
  /** Shows a change now and holds back list answers until it is saved. Call the result, then reload. */
  const patchUntilSaved = useCallback((ids: string[], patch: GmailBulkPatch) => {
    saving.current++;
    patchRows(ids, patch);
    return () => { saving.current--; };
  }, [patchRows]);

  useEffect(() => { if (window.localStorage.getItem("gmail-theme") === "dark") setTheme("dark"); }, []);
  // Menus, popovers and sheets are portalled to <body>, so the palette is also set on the document root.
  useLayoutEffect(() => {
    const style = document.documentElement.style;
    const palette = mailPalette(theme);
    for (const [name, value] of Object.entries(palette)) style.setProperty(name, value);
    return () => { for (const name of Object.keys(palette)) style.removeProperty(name); };
  }, [theme]);
  const toggleTheme = () => setTheme(previous => { const next = previous === "light" ? "dark" : "light"; window.localStorage.setItem("gmail-theme", next); return next; });

  // Fill the dashboard content area edge to edge, like a mail app.
  useLayoutEffect(() => {
    const measure = () => {
      const element = root.current;
      if (!element) return;
      setHeight(Math.max(520, Math.floor(window.innerHeight - (element.getBoundingClientRect().top + window.scrollY))));
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    const header = root.current?.closest("[data-slot='sidebar-inset']")?.querySelector("header");
    if (header) observer?.observe(header);
    return () => { window.removeEventListener("resize", measure); observer?.disconnect(); };
  }, []);

  useEffect(() => {
    // The page just loaded with this list. After going back, that copy can be old, so it is checked again.
    if (useInitial.current && initial && !cache.lists.size) { useInitial.current = false; cache.setList(filtersKey, initial); return; }
    useInitial.current = false;
    const controller = new AbortController();
    const started = edits.current;
    const saved = cache.lists.get(filtersKey);
    if (saved) setShown(current => current?.key === filtersKey ? current : { key: filtersKey, page: saved });
    setFetching(true);
    mailRequest({ op: "list", filters }, controller.signal).then(result => {
      if (controller.signal.aborted || started !== edits.current || saving.current) return;
      cache.setList(filtersKey, result);
      setError(null);
      // Reading an email can remove it from the current view (Unread); keep its neighbours reachable until it is closed.
      const reading = openIdRef.current;
      setShown(current => reading && !pendingOpen.current && current?.key === filtersKey && current.page.messages.some(message => message.id === reading) && !result.messages.some(message => message.id === reading)
        ? current : { key: filtersKey, page: result });
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load emails. Refresh to try again."); })
      .finally(() => { if (!controller.signal.aborted) setFetching(false); });
    return () => controller.abort();
    // `filters` is represented by its key, so equal filters never load twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersKey, revision, cache]);

  // Reload the list when a mail check finishes, but not for the first status report.
  const checkStamp = data ? connected ? mailboxes.map(mailbox => `${mailbox.id}|${mailbox.lastSyncedAt}|${mailbox.lastSyncAttemptAt}`).join() : "disconnected" : null;
  const lastStamp = useRef<string | null>(null);
  useEffect(() => {
    if (!checkStamp) return;
    if (lastStamp.current && lastStamp.current !== checkStamp) setRevision(value => value + 1);
    lastStamp.current = checkStamp;
  }, [checkStamp]);

  // A mailbox that was just disconnected cannot stay selected.
  useEffect(() => { if (data && mailboxFilter !== "ALL" && !currentMailbox) setFilters(previous => ({ ...previous, mailbox: "ALL", page: 1 })); }, [data, mailboxFilter, currentMailbox]);

  // Closing an email picks up anything that was held back while it was open.
  useEffect(() => {
    if (openIdRef.current && !openId) setRevision(value => value + 1);
    openIdRef.current = openId;
  }, [openId]);

  const prefetchList = useCallback(async (next: InboxFilters) => {
    const key = listKey(next);
    if (cache.lists.has(key)) return;
    const started = edits.current;
    try { const result = await mailRequest({ op: "list", filters: next }); if (started === edits.current && !saving.current) cache.setList(key, result); } catch { /* Loaded normally when opened. */ }
  }, [cache]);
  // Once the current list is on screen, quietly get the likely next clicks ready.
  const listReady = !!shown && shown.key === filtersKey && connected;
  const hasNextPage = currentPage < totalPages;
  useEffect(() => {
    if (!listReady) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      if (hasNextPage) await prefetchList({ ...filters, page: currentPage + 1 });
      for (const item of views) if (active && !document.hidden) await prefetchList(viewFilters(item.id, mailboxFilter));
    }, 500);
    return () => { active = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listReady, filtersKey, hasNextPage, prefetchList]);
  const firstIds = messages.slice(0, 6).map(message => message.id).join();
  useEffect(() => {
    if (!listReady || !firstIds) return;
    const timer = window.setTimeout(() => { for (const id of firstIds.split(",")) void cache.warm(id); }, 300);
    return () => window.clearTimeout(timer);
  }, [listReady, firstIds, cache]);
  const hoverTimer = useRef<number | undefined>(undefined);
  const warmSoon = (id: string) => { window.clearTimeout(hoverTimer.current); hoverTimer.current = window.setTimeout(() => void cache.warm(id), 60); };

  useEffect(() => {
    const timer = window.setTimeout(() => setFilters(previous => previous.search === searchText.trim() ? previous : { ...previous, search: searchText.trim(), page: 1 }), 200);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const openMessage = useCallback((id: string, replace = false) => {
    const url = `${window.location.pathname}?message=${encodeURIComponent(id)}`;
    if (replace || new URLSearchParams(window.location.search).has("message")) window.history.replaceState(null, "", url);
    else { window.history.pushState(null, "", url); pushed.current = true; }
    unreadOpened.current = !messagesRef.current.find(message => message.id === id)?.read;
    if (unreadOpened.current) patchRows([id], { read: true });
  }, [patchRows]);
  const closeMessage = useCallback(() => {
    if (pushed.current) { pushed.current = false; window.history.back(); }
    else window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => {
    if (!page || !pendingOpen.current || shown?.key !== filtersKey) return;
    const target = pendingOpen.current === "first" ? page.messages[0] : page.messages.at(-1);
    pendingOpen.current = null;
    if (target) openMessage(target.id, true);
  }, [page, shown?.key, filtersKey, openMessage]);

  const openIndex = openId ? messages.findIndex(message => message.id === openId) : -1;
  const position = {
    index: openIndex >= 0 ? (currentPage - 1) * pageSize + openIndex : 0, total: openIndex >= 0 ? page?.total || 0 : 0,
    hasNewer: openIndex > 0 || (openIndex === 0 && currentPage > 1), hasOlder: openIndex >= 0 && (openIndex < messages.length - 1 || currentPage < totalPages),
  };
  // Newer and older emails open from memory too.
  const neighbours = openIndex >= 0 ? [messages[openIndex + 1]?.id, messages[openIndex - 1]?.id].filter(Boolean).join() : cursor >= 0 ? messages[cursor]?.id ?? "" : "";
  useEffect(() => { for (const id of neighbours.split(",")) if (id) void cache.warm(id); }, [neighbours, cache]);
  const navigate = useCallback((direction: "newer" | "older") => {
    if (openIndex < 0) return;
    const next = openIndex + (direction === "older" ? 1 : -1);
    if (next >= 0 && next < messages.length) { openMessage(messages[next].id, true); return; }
    if (direction === "older" && currentPage < totalPages) { pendingOpen.current = "first"; setFilters(previous => ({ ...previous, page: currentPage + 1 })); }
    if (direction === "newer" && currentPage > 1) { pendingOpen.current = "last"; setFilters(previous => ({ ...previous, page: currentPage - 1 })); }
  }, [openIndex, messages, currentPage, totalPages, openMessage]);

  const applyPatch = useCallback((ids: string[], patch: GmailBulkPatch, done?: string) => {
    if (!ids.length) return;
    const previous = messages.filter(message => ids.includes(message.id)).map(({ id, read, starred, status }) => ({ id, read, starred, status }));
    const saved = patchUntilSaved(ids, patch);
    startTransition(async () => {
      try {
        await updateGmailMessagesAction(ids, patch);
        if (done) toast(done, { action: { label: "Undo", onClick: () => startTransition(async () => {
          for (const key of Object.keys(patch) as (keyof GmailBulkPatch)[]) {
            const groups = new Map<string, string[]>();
            for (const row of previous) groups.set(String(row[key]), [...(groups.get(String(row[key])) || []), row.id]);
            for (const [value, group] of groups) await updateGmailMessagesAction(group, { [key]: key === "status" ? value : value === "true" } as GmailBulkPatch);
          }
          reload();
        }) } });
      } catch { toast.error("Could not update these conversations. Please try again."); }
      saved();
      reload();
    });
  }, [messages, reload, patchUntilSaved]);

  /** A prepared draft opens at its prices; otherwise the email opens with the choice at the top. */
  const startDraft = (row: Row) => {
    if (!row.suggest?.ready) { openMessage(row.id); return; }
    const { kind } = row.suggest;
    startTransition(async () => {
      try { const record = await createSalesDraftFromGmailAction(row.id, kind); router.push(record.href); reload(); }
      catch { toast.error("Could not open the draft. Please try again."); }
    });
  };
  const chooseAutoPrepare = (enabled: boolean) => startTransition(async () => {
    try { await setGmailAutoPrepareAction(enabled); await refreshState(); toast(enabled ? "New enquiries and orders will be prepared automatically." : "You can turn this on later in Mailbox settings."); }
    catch { toast.error("Could not save this setting. Please try again."); }
  });

  const selectedIds = messages.filter(message => selected.has(message.id)).map(message => message.id);
  const selectedRows = messages.filter(message => selected.has(message.id));
  const plural = (count: number) => count === 1 ? "Conversation" : `${count} conversations`;
  const bulk = {
    done: () => { applyPatch(selectedIds, { status: "DONE" }, `${plural(selectedIds.length)} marked as done.`); setSelected(new Set()); },
    read: (read: boolean) => applyPatch(selectedIds, { read }, `${plural(selectedIds.length)} marked as ${read ? "read" : "unread"}.`),
    star: (starred: boolean) => applyPatch(selectedIds, { starred }, `${plural(selectedIds.length)} ${starred ? "starred" : "unstarred"}.`),
    status: (status: "NEW" | "IN_PROGRESS" | "DONE") => applyPatch(selectedIds, { status }, `${plural(selectedIds.length)} moved to ${statusLabel[status]}.`),
  };
  const selectBy = (predicate: (row: Row) => boolean) => setSelected(new Set(messages.filter(predicate).map(message => message.id)));
  const compose = useCallback((draft: ComposeDraft = newDraft({ mailboxId: currentMailbox?.id })) => setDrafts(previous => [...previous.slice(-2), draft]), [currentMailbox?.id]);
  const sendDraft = (draft: ComposeDraft) => {
    setDrafts(previous => previous.filter(item => item.key !== draft.key));
    sendWithUndo(draft, { onSent: reload, onRestore: restored => setDrafts(previous => [...previous.filter(item => item.key !== restored.key).slice(-2), restored]) });
  };

  // Gmail keyboard shortcuts.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (ignoreShortcut(event)) return;
      const key = event.key;
      const run = (action: () => void) => { event.preventDefault(); action(); };
      if (key === "c") return run(() => compose());
      if (key === "/") return run(() => searchInput.current?.focus());
      if (key === "?") return run(() => setShortcutsOpen(true));
      if (openId) {
        if (key === "u" || key === "Escape") return run(closeMessage);
        if (key === "j") return run(() => navigate("older"));
        if (key === "k") return run(() => navigate("newer"));
        return;
      }
      const row = messages[cursor];
      if (key === "j" || key === "ArrowDown") return run(() => setCursor(value => Math.min(messages.length - 1, value + 1)));
      if (key === "k" || key === "ArrowUp") return run(() => setCursor(value => Math.max(0, value - 1)));
      if ((key === "o" || key === "Enter") && row && !(event.target instanceof HTMLButtonElement)) return run(() => openMessage(row.id));
      if (key === "x" && row) return run(() => setSelected(previous => { const next = new Set(previous); if (next.has(row.id)) next.delete(row.id); else next.add(row.id); return next; }));
      const targets = selectedIds.length ? selectedIds : row ? [row.id] : [];
      if (key === "s" && row) return run(() => applyPatch([row.id], { starred: !row.starred }));
      if (key === "e" && targets.length) return run(() => { applyPatch(targets, { status: "DONE" }, `${plural(targets.length)} marked as done.`); setSelected(new Set()); });
      if (key === "I" && targets.length) return run(() => applyPatch(targets, { read: true }, `${plural(targets.length)} marked as read.`));
      if (key === "U" && targets.length) return run(() => applyPatch(targets, { read: false }, `${plural(targets.length)} marked as unread.`));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId, messages, cursor, selectedIds, compose, closeMessage, navigate, openMessage, applyPatch]);

  const showList = (next: InboxFilters) => {
    const saved = cache.lists.get(listKey(next));
    setShown(saved ? { key: listKey(next), page: saved } : null);
    setSearchText("");
    change(next);
  };
  useEffect(() => { if (cursor >= 0) document.getElementById(`mail-row-${cursor}`)?.scrollIntoView({ block: "nearest" }); }, [cursor]);

  const selectView = (next: View) => {
    setNavOpen(false);
    if (openId) closeMessage();
    showList(viewFilters(next, mailboxFilter));
  };
  const selectLabel = (patch: Partial<InboxFilters>) => {
    setNavOpen(false);
    if (openId) closeMessage();
    showList({ ...initialFilters, mailbox: mailboxFilter, ...patch });
  };
  const selectMailbox = (mailbox: string) => {
    setNavOpen(false);
    if (openId) closeMessage();
    showList({ ...viewFilters(view, mailbox), status: filters.status, category: filters.category, linked: filters.linked, attachment: filters.attachment });
  };

  const navigation = (collapsed: boolean) => <div className="flex flex-col gap-0.5 pb-4">
    <div className={cn("pb-3 pt-1", collapsed ? "px-2" : "pl-2 pr-4")}>
      <button type="button" onClick={() => { setNavOpen(false); compose(); }} title="Compose (c)"
        className={cn("inline-flex h-14 items-center gap-3 rounded-2xl bg-(--gm-compose) text-sm font-medium text-(--gm-compose-text) transition-shadow hover:shadow-[0_1px_3px_1px_rgba(0,0,0,.15),0_1px_2px_rgba(0,0,0,.3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary)", collapsed ? "w-14 justify-center" : "pl-4 pr-6")}>
        <Pencil className="size-5" aria-hidden="true" />{!collapsed && "Compose"}
      </button>
    </div>
    {several && <>
      <NavItem icon={Mail} label="All mailboxes" collapsed={collapsed} active={mailboxFilter === "ALL"} count={data?.unreadCount} onClick={() => selectMailbox("ALL")} />
      {mailboxes.map(mailbox => <NavItem key={mailbox.id} icon={AtSign} label={mailbox.email} collapsed={collapsed} active={mailboxFilter === mailbox.id} count={mailbox.unreadCount} onClick={() => selectMailbox(mailbox.id)} />)}
      <span className={cn("my-2 h-px bg-(--gm-border)", collapsed ? "mx-auto w-8" : "mx-6")} aria-hidden="true" />
    </>}
    {views.map(item => <NavItem key={item.id} icon={item.icon} label={item.label} collapsed={collapsed} onClick={() => selectView(item.id)}
      active={view === item.id && filters.status === "ALL" && filters.linked === "ALL" && filters.category === "ALL" && !filters.attachment}
      count={item.id === "ALL" || item.id === "UNREAD" ? unreadCount : item.id === "NEEDS_QUOTATION" ? needs?.quotation : item.id === "NEEDS_ORDER" ? needs?.order : undefined} />)}
    {!collapsed && <h2 className="px-6 pb-1 pt-4 text-base font-medium text-(--gm-text)">Tags</h2>}
    {collapsed && <span className="mx-auto my-2 h-px w-8 bg-(--gm-border)" aria-hidden="true" />}
    {mailCategories.map((category: MailCategory) => <NavItem key={category} icon={Tag} label={mailCategoryLabels[category]} collapsed={collapsed} tone={categoryColor[category]} active={view === "ALL" && filters.category === category} onClick={() => selectLabel({ category })} />)}
    {!collapsed && <h2 className="px-6 pb-1 pt-4 text-base font-medium text-(--gm-text)">Status</h2>}
    {collapsed && <span className="mx-auto my-2 h-px w-8 bg-(--gm-border)" aria-hidden="true" />}
    {(["NEW", "IN_PROGRESS", "DONE"] as const).map(status => <NavItem key={status} icon={Tag} label={statusLabel[status]} collapsed={collapsed} tone={{ NEW: "#1a73e8", IN_PROGRESS: "#f9ab00", DONE: "#1e8e3e" }[status]}
      active={view === "ALL" && filters.status === status} onClick={() => selectLabel({ status })} />)}
    <NavItem icon={Link2Off} label="Not linked yet" collapsed={collapsed} active={view === "ALL" && filters.linked === "UNLINKED" && filters.status === "ALL"} onClick={() => selectLabel({ linked: "UNLINKED" })} />
    <NavItem icon={Paperclip} label="Has attachments" collapsed={collapsed} active={view === "ALL" && !!filters.attachment && filters.status === "ALL" && filters.linked === "ALL"} onClick={() => selectLabel({ attachment: true })} />
  </div>;

  const allChecked = messages.length > 0 && selectedIds.length === messages.length;
  const start = page?.total ? (currentPage - 1) * pageSize + 1 : 0;
  const end = Math.min(page?.total || 0, currentPage * pageSize);
  const emptyText = !connected ? "Connect Gmail to read customer orders and enquiries here."
    : hasFilters ? "No messages matched your search. Try other words or clear the filters." : views.find(item => item.id === view)!.empty;
  const notices: ReactNode[] = [
    undecided.length ? <div key="prepare" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-(--gm-app) px-4 py-3 text-sm text-(--gm-text)">
      <p className="min-w-60 flex-1 leading-6"><span className="font-medium">Have drafts ready before you open the email?</span> New enquiries, purchase orders and their PDFs {several ? ` sent to ${undecided.map(mailbox => mailbox.email).join(", ")} ` : " "}are read by the AI reader, which sends their contents to the AI service and uses AI credits. You check items and prices before finalizing.</p>
      <span className="flex gap-2"><button type="button" disabled={pending} onClick={() => chooseAutoPrepare(true)} className="h-9 rounded-full bg-(--gm-primary) px-5 font-medium text-(--gm-on-primary) hover:shadow disabled:opacity-60">Turn on</button><button type="button" disabled={pending} onClick={() => chooseAutoPrepare(false)} className="h-9 rounded-full px-4 font-medium text-(--gm-primary) hover:bg-(--gm-primary)/8">Not now</button></span>
    </div> : null,
    outcome === "connected" && connected ? <p key="ok" role="status" className="bg-[#e6f4ea] text-[#0d652d]">{several ? `Gmail connected. Mail from ${mailboxes.length} mailboxes appears here together.` : "Gmail connected. Your customer conversations are ready."}</p> : null,
    outcome === "failed" ? <p key="failed" role="alert" className="bg-[#fce8e6] text-[#b3261e]">Gmail could not be connected. Check Google access and try again in settings.</p> : null,
    syncError ? <p key="sync" role="alert" className="bg-[#fce8e6] text-[#b3261e]">{syncError}</p> : null,
  ].filter(Boolean);

  const list = <div className="flex h-full min-h-0 flex-col">
    <div className="flex h-12 shrink-0 items-center gap-0.5 px-2 sm:px-3">
      <div className="flex items-center rounded-md hover:bg-(--gm-text)/4">
        <MailCheckbox label="Select all" checked={allChecked} indeterminate={selectedIds.length > 0 && !allChecked} onChange={checked => setSelected(checked ? new Set(messages.map(message => message.id)) : new Set())} />
        <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label="Select conversations" className="-ml-1 inline-flex h-8 w-4 items-center justify-center rounded text-(--gm-muted)"><ChevronDown className="size-3.5" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className={gmailMenu}><DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => selectBy(() => true)}>All</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setSelected(new Set())}>None</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => selectBy(row => row.read)}>Read</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => selectBy(row => !row.read)}>Unread</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => selectBy(row => row.starred)}>Starred</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => selectBy(row => !row.starred)}>Unstarred</DropdownMenuItem>
          </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
      </div>
      {selectedIds.length > 0 ? <>
        <button type="button" className={gmailIconButton} disabled={pending} aria-label="Mark as done" title="Mark as done (e)" onClick={bulk.done}><CircleCheck /></button>
        {selectedRows.some(row => !row.read)
          ? <button type="button" className={gmailIconButton} disabled={pending} aria-label="Mark as read" title="Mark as read (Shift+i)" onClick={() => bulk.read(true)}><MailOpen /></button>
          : <button type="button" className={gmailIconButton} disabled={pending} aria-label="Mark as unread" title="Mark as unread (Shift+u)" onClick={() => bulk.read(false)}><Mail /></button>}
        <button type="button" className={gmailIconButton} disabled={pending} aria-label={selectedRows.every(row => row.starred) ? "Remove star" : "Add star"} title={selectedRows.every(row => row.starred) ? "Remove star" : "Add star"} onClick={() => bulk.star(!selectedRows.every(row => row.starred))}><Star className={cn(selectedRows.every(row => row.starred) && "fill-[#fbbc04] text-[#fbbc04]")} /></button>
        <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className={gmailIconButton} disabled={pending} aria-label="Work status" title="Work status"><Tag /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className={gmailMenu}><DropdownMenuLabel>Move to</DropdownMenuLabel><DropdownMenuGroup>
            {(["NEW", "IN_PROGRESS", "DONE"] as const).map(status => <DropdownMenuItem key={status} onSelect={() => bulk.status(status)}><Check className={cn(!selectedRows.every(row => row.status === status) && "invisible")} />{statusLabel[status]}</DropdownMenuItem>)}
          </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
        <span className="ml-1 hidden text-xs text-(--gm-muted) sm:inline">{selectedIds.length} selected</span>
      </> : <>
        <button type="button" className={gmailIconButton} disabled={checking || connectionLoading || !connected} aria-label="Refresh" title="Check mail"
          onClick={() => startCheck(async () => { await refresh({ rescan: true }); setRevision(value => value + 1); })}><RotateCw className={cn(checking && "animate-spin motion-reduce:animate-none")} /></button>
        <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className={gmailIconButton} aria-label="More" title="More"><EllipsisVertical /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className={gmailMenu}><DropdownMenuGroup>
            <DropdownMenuItem disabled={!unreadCount} onSelect={() => { const saved = patchUntilSaved(messages.map(message => message.id), { read: true }); startTransition(async () => { try { await markAllGmailNotificationsReadAction(currentMailbox?.id); toast(currentMailbox ? `All conversations in ${currentMailbox.email} marked as read.` : "All conversations marked as read."); } catch { toast.error("Could not mark mail as read."); } saved(); reload(); }); }}><MailOpen />Mark all as read</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setShortcutsOpen(true)}><Keyboard />Keyboard shortcuts</DropdownMenuItem>
          </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
      </>}
      <div className="ml-auto flex items-center gap-0.5">
        <span className="px-2 text-xs tabular-nums text-(--gm-muted)" role="status">{!page && !error ? "Loading…" : page?.total ? `${start.toLocaleString("en-IN")}–${end.toLocaleString("en-IN")} of ${page.total.toLocaleString("en-IN")}` : ""}</span>
        <button type="button" className={gmailIconButton} aria-label="Newer" title="Newer" disabled={currentPage <= 1 || loading} onClick={() => setFilters(previous => ({ ...previous, page: currentPage - 1 }))}><ChevronLeft /></button>
        <button type="button" className={gmailIconButton} aria-label="Older" title="Older" disabled={currentPage >= totalPages || loading} onClick={() => setFilters(previous => ({ ...previous, page: currentPage + 1 }))}><ChevronRight /></button>
      </div>
    </div>
    {(filterChips.length > 0 || filters.search) && <div className="flex flex-wrap items-center gap-2 border-b border-(--gm-border) px-4 pb-2">
      {filterChips.map(chip => <button key={chip.key} type="button" onClick={() => change(chip.clear)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-(--gm-active) pl-3 pr-2 text-sm text-(--gm-compose-text) hover:bg-(--gm-active-hover)">{chip.label}<X className="size-4" aria-label="Remove filter" /></button>)}
      <button type="button" onClick={() => { setSearchText(""); change({ ...initialFilters, mailbox: mailboxFilter, read: filters.read, starred: filters.starred, salesView: filters.salesView, needs: filters.needs }); }} className="h-8 rounded-lg px-3 text-sm font-medium text-(--gm-primary) hover:bg-(--gm-primary)/8">Clear search</button>
    </div>}
    {notices.length > 0 && <div className="flex flex-col gap-2 px-4 pb-2 [&>p]:rounded-lg [&>p]:px-4 [&>p]:py-2 [&>p]:text-sm" role="region" aria-label="Notices">{notices}</div>}
    {error && <div className="mx-4 mb-2 flex flex-wrap items-center gap-3 rounded-lg bg-[#fce8e6] px-4 py-2"><p role="alert" className="text-sm text-[#b3261e]">{error}</p><button type="button" className="text-sm font-medium text-(--gm-primary) hover:underline" onClick={() => setRevision(value => value + 1)}>Try again</button></div>}
    <div className="min-h-0 flex-1 overflow-y-auto border-t border-(--gm-border) [scrollbar-width:thin]" aria-busy={loading}>
      {!page && !error ? <ul aria-label="Loading conversations">{Array.from({ length: 10 }, (_, index) => <li key={index} className="flex h-10 items-center gap-4 border-b border-(--gm-border) px-4"><Skeleton className="size-4" /><Skeleton className="h-3 w-32" /><Skeleton className="h-3 flex-1" /><Skeleton className="h-3 w-12" /></li>)}</ul>
        : !messages.length ? !error && (data || connectionLoading === false) && <div className="flex min-h-72 flex-col items-center justify-center gap-4 px-6 py-16 text-center">
          <p className="max-w-md text-sm leading-6 text-(--gm-muted)">{emptyText}</p>
          {connected ? hasFilters && <button type="button" className="text-sm font-medium text-(--gm-primary) hover:underline" onClick={() => { setSearchText(""); setFilters({ ...initialFilters, mailbox: mailboxFilter }); }}>Clear search</button>
            : data?.configured && <a href="/api/gmail/connect" className="inline-flex h-10 items-center rounded-full bg-(--gm-primary) px-6 text-sm font-medium text-(--gm-on-primary) hover:shadow">Connect Gmail</a>}
        </div>
        : <ul aria-label="Conversations" className={cn(loading && "opacity-60 transition-opacity")}>
          {messages.map((row, index) => {
            const sender = senderParts(row.sender);
            const checked = selected.has(row.id);
            const unread = !row.read;
            const toggle = (value: boolean) => setSelected(previous => { const next = new Set(previous); if (value) next.add(row.id); else next.delete(row.id); return next; });
            const suggestion = row.suggest && <button type="button" disabled={pending} onClick={() => startDraft(row)} title={row.suggest.ready ? "Items are read. Open the draft and check the prices." : undefined}
              className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary) disabled:opacity-60 [&_svg]:size-3.5", row.suggest.ready ? "bg-(--gm-primary) text-(--gm-on-primary) hover:shadow" : "border border-(--gm-outline) text-(--gm-primary) hover:bg-(--gm-primary)/8")}>
              {row.suggest.kind === "QUOTATION" ? <FilePlus2 aria-hidden="true" /> : <ShoppingCart aria-hidden="true" />}
              {row.suggest.reading ? "Reading items…" : row.suggest.ready ? `${row.suggest.kind === "QUOTATION" ? "Quotation" : "Order"} draft · ${row.suggest.ready} ${row.suggest.ready === 1 ? "item" : "items"}` : row.suggest.kind === "QUOTATION" ? "Create quotation" : "Create order"}
            </button>;
            const receivedBy = several && !currentMailbox ? mailboxes.find(mailbox => mailbox.id === row.mailboxId) : undefined;
            const labels = <>{receivedBy && <MailLabel><span title={`Received by ${receivedBy.email}`}>{mailboxName(receivedBy.email, mailboxes)}</span></MailLabel>}<CategoryTag category={row.category} />{row.status !== "NEW" && <MailLabel tone={statusTone[row.status]}>{statusLabel[row.status]}</MailLabel>}{row.links.slice(0, 2).map(link => <MailLabel key={link} tone="blue">{link}</MailLabel>)}</>;
            return <li key={row.id} id={`mail-row-${index}`} onMouseDown={() => setCursor(index)} onPointerEnter={() => warmSoon(row.id)} onPointerDown={() => void cache.warm(row.id)} onPointerLeave={() => window.clearTimeout(hoverTimer.current)}
              className={cn("group relative border-b border-(--gm-border) text-sm", checked ? "bg-(--gm-selected)" : unread ? "bg-(--gm-surface)" : "bg-(--gm-read)",
                "md:hover:z-[1] md:hover:shadow-[inset_1px_0_0_#dadce0,inset_-1px_0_0_#dadce0,0_1px_2px_0_rgba(60,64,67,.3),0_1px_3px_1px_rgba(60,64,67,.15)]",
                cursor === index && "before:absolute before:inset-y-0 before:left-0 before:z-[2] before:w-[3px] before:bg-(--gm-primary)")}>
              {/* Desktop: one dense line, like Gmail's default density. */}
              <div className="hidden h-10 items-center md:flex">
                <span className="flex shrink-0 items-center pl-2"><MailCheckbox label={`Select ${row.subject}`} checked={checked} onChange={toggle} /><StarButton starred={row.starred} onToggle={() => applyPatch([row.id], { starred: !row.starred })} /></span>
                <button type="button" onClick={() => openMessage(row.id)} className="flex h-full min-w-0 flex-1 items-center gap-3 pl-1 pr-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--gm-primary)">
                  <span className={cn("w-[168px] shrink-0 truncate lg:w-[200px]", unread ? "font-bold text-(--gm-text)" : "text-(--gm-text)")} title={row.sender}>{sender.name}</span>
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    {labels}
                    <span className="min-w-0 flex-1 truncate"><span className={cn(unread ? "font-bold text-(--gm-text)" : "text-(--gm-text)")}>{row.subject || "(no subject)"}</span>{row.snippet && <span className="text-(--gm-muted)"> - {row.snippet}</span>}</span>
                  </span>
                </button>
                {suggestion}
                <span onClick={() => openMessage(row.id)} className="flex h-full cursor-pointer items-center gap-3 pl-3 pr-4">
                  {row.hasAttachments && <Paperclip className="size-4 shrink-0 text-(--gm-muted)" aria-label="Has attachments" />}
                  <time suppressHydrationWarning dateTime={row.receivedAt} className={cn("w-[72px] shrink-0 text-right text-xs tabular-nums group-hover:invisible group-focus-within:invisible", unread ? "font-bold text-(--gm-text)" : "text-(--gm-muted)")}>{listDate(row.receivedAt)}</time>
                </span>
                <span className="absolute right-2 top-1 hidden items-center bg-inherit group-hover:flex group-focus-within:flex">
                  <button type="button" className={cn(gmailIconButton, "size-8 [&_svg]:size-[18px]")} aria-label="Mark as done" title="Mark as done" onClick={() => applyPatch([row.id], { status: row.status === "DONE" ? "NEW" : "DONE" }, row.status === "DONE" ? "Conversation moved back to New." : "Conversation marked as done.")}><CircleCheck className={cn(row.status === "DONE" && "text-[#188038]")} /></button>
                  <button type="button" className={cn(gmailIconButton, "size-8 [&_svg]:size-[18px]")} aria-label={unread ? "Mark as read" : "Mark as unread"} title={unread ? "Mark as read" : "Mark as unread"} onClick={() => applyPatch([row.id], { read: unread })}>{unread ? <MailOpen /> : <Mail />}</button>
                </span>
              </div>
              {/* Mobile: avatar, sender, subject and snippet, like the Gmail app. */}
              <div className="relative flex gap-3 px-4 py-3 md:hidden">
                <button type="button" aria-pressed={checked} aria-label={checked ? `Deselect ${row.subject}` : `Select ${row.subject}`} onClick={() => toggle(!checked)} className="shrink-0 self-start rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary)">
                  {checked ? <span className="inline-flex size-10 items-center justify-center rounded-full bg-(--gm-primary) text-(--gm-on-primary)"><Check className="size-5" /></span> : <MailAvatar name={sender.name} seed={sender.email} />}
                </button>
                <button type="button" onClick={() => openMessage(row.id)} className="min-w-0 flex-1 text-left focus-visible:outline-none">
                  <span className="flex items-baseline gap-2"><span className={cn("min-w-0 flex-1 truncate text-[15px]", unread ? "font-bold text-(--gm-text)" : "text-(--gm-muted)")}>{sender.name}</span><time suppressHydrationWarning dateTime={row.receivedAt} className={cn("shrink-0 text-xs", unread ? "font-bold text-(--gm-text)" : "text-(--gm-muted)")}>{listDate(row.receivedAt)}</time></span>
                  <span className={cn("block truncate", unread ? "font-bold text-(--gm-text)" : "text-(--gm-muted)")}>{row.subject || "(no subject)"}</span>
                  <span className="flex items-center gap-1.5 pr-8"><span className="min-w-0 flex-1 truncate text-(--gm-muted)">{row.snippet}</span>{row.hasAttachments && <Paperclip className="size-3.5 shrink-0 text-(--gm-muted)" aria-label="Has attachments" />}</span>
                  {(receivedBy || row.category || row.status !== "NEW" || row.links.length > 0) && <span className="mt-1 flex flex-wrap gap-1 pr-8">{labels}</span>}
                </button>
                <span className="absolute right-2 top-9"><StarButton starred={row.starred} onToggle={() => applyPatch([row.id], { starred: !row.starred })} /></span>
              </div>
              {suggestion && <div className="px-4 pb-3 pl-[68px] md:hidden">{suggestion}</div>}
            </li>;
          })}
        </ul>}
      {page && <footer className="flex flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs text-(--gm-muted)">
        <span>{page.unindexed ? `${page.unindexed.toLocaleString("en-IN")} older emails are being indexed for search.` : "Search covers imported customer mail."}</span>
        {data && connected && <span>{lastChecked ? `Last checked ${new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(lastChecked))} IST` : "Waiting for the first mail check"} · {data.backgroundEnabled ? "Updates automatically" : "Updates while open"}</span>}
      </footer>}
    </div>
  </div>;

  const row = messages.find(message => message.id === openId);
  return <div ref={root} style={{ ...mailPalette(theme), ...(height ? { height } : {}) }}
    className="-m-3 flex min-h-[520px] flex-col bg-(--gm-app) font-[Roboto,Arial,sans-serif] text-(--gm-text) sm:-m-4 xl:-m-8 [&_::selection]:bg-(--gm-selected) [&_[data-slot=skeleton]]:bg-(--gm-search)">
    <header className="flex h-16 shrink-0 items-center gap-2 px-2 md:px-4">
      <button type="button" className={cn(gmailIconButton, "md:hidden")} aria-label="Main menu" onClick={() => setNavOpen(true)}><Menu /></button>
      <button type="button" className={cn(gmailIconButton, "hidden md:inline-flex")} aria-label={navCollapsed ? "Expand menu" : "Collapse menu"} aria-expanded={!navCollapsed} onClick={() => setNavCollapsed(value => !value)}><Menu /></button>
      <div className={cn("hidden shrink-0 items-center gap-2 lg:flex", navCollapsed ? "w-auto pr-4" : "w-[196px]")}>
        <span className="inline-flex size-8 items-center justify-center rounded-lg bg-(--gm-primary) text-(--gm-on-primary)"><Mail className="size-[18px]" aria-hidden="true" /></span>
        <h1 className="text-[22px] text-(--gm-muted)">Mail</h1>
      </div>
      <form role="search" className="relative min-w-0 max-w-[720px] flex-1" onSubmit={event => { event.preventDefault(); setFilters(previous => ({ ...previous, search: searchText.trim(), page: 1 })); searchInput.current?.blur(); }}>
        <div className={cn("flex h-12 items-center rounded-full bg-(--gm-search) transition-[background-color,box-shadow] focus-within:bg-(--gm-surface) focus-within:shadow-[0_1px_1px_0_rgba(65,69,73,.3),0_1px_3px_1px_rgba(65,69,73,.15)]", advanced && "rounded-b-none rounded-t-3xl bg-(--gm-surface) shadow-[0_1px_1px_0_rgba(65,69,73,.3),0_1px_3px_1px_rgba(65,69,73,.15)]")}>
          <button type="submit" className={cn(gmailIconButton, "ml-1")} aria-label="Search mail"><Search /></button>
          <input ref={searchInput} value={searchText} onChange={event => setSearchText(event.target.value)} maxLength={250} placeholder="Search mail" aria-label="Search mail"
            onKeyDown={event => { if (event.key === "Escape") { event.currentTarget.blur(); setAdvanced(null); } }} className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-(--gm-muted)" />
          {searchText && <button type="button" className={gmailIconButton} aria-label="Clear search" onClick={() => { setSearchText(""); setFilters(previous => ({ ...previous, search: "", page: 1 })); }}><X /></button>}
          <button type="button" className={cn(gmailIconButton, "mr-1", (advanced || filterChips.length > 0) && "text-(--gm-primary)")} aria-label="Show search options" aria-expanded={!!advanced} onClick={() => setAdvanced(value => value ? null : { ...filters })}><SlidersHorizontal /></button>
        </div>
        {advanced && <div className={cn(gmailControls, "absolute inset-x-0 top-12 z-30  rounded-b-3xl bg-(--gm-surface) px-6 pb-5 pt-3 shadow-[0_4px_8px_3px_rgba(60,64,67,.15),0_1px_3px_rgba(60,64,67,.3)]")}>
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-[110px_minmax(0,1fr)] sm:items-center [&_input]:h-9 [&_input]:w-full [&_input]:border-b [&_input]:border-(--gm-border) [&_input]:bg-transparent [&_input]:text-sm [&_input]:outline-none focus-within:[&_input:focus]:border-(--gm-primary) [&_label]:text-sm [&_label]:text-(--gm-muted)">
            <label htmlFor="mail-has-words">Has the words</label><input id="mail-has-words" maxLength={250} value={advanced.search || ""} onChange={event => setAdvanced({ ...advanced, search: event.target.value })} />
            <label htmlFor="mail-sender">From</label><input id="mail-sender" maxLength={250} value={advanced.sender || ""} onChange={event => setAdvanced({ ...advanced, sender: event.target.value })} />
            <label htmlFor="mail-from">Date from</label><div className="flex items-center gap-3"><input id="mail-from" type="date" value={advanced.from || ""} onChange={event => setAdvanced({ ...advanced, from: event.target.value })} /><span className="text-sm text-(--gm-muted)">to</span><input aria-label="Date to" type="date" min={advanced.from || undefined} value={advanced.to || ""} onChange={event => setAdvanced({ ...advanced, to: event.target.value })} /></div>
            <span className="text-sm text-(--gm-muted)">Tag</span><div className="max-w-60"><InboxSelect label="Tag" value={advanced.category || "ALL"} onChange={value => setAdvanced({ ...advanced, category: value as InboxFilters["category"] })} options={[["ALL", "Any tag"], ...mailCategories.map((category): [string, string] => [category, mailCategoryLabels[category]])]} /></div>
            <span className="text-sm text-(--gm-muted)">Work status</span><div className="max-w-60"><InboxSelect label="Work status" value={advanced.status || "ALL"} onChange={value => setAdvanced({ ...advanced, status: value as InboxFilters["status"] })} options={[["ALL", "Any status"], ["NEW", "New"], ["IN_PROGRESS", "In progress"], ["DONE", "Done"]]} /></div>
            <span className="text-sm text-(--gm-muted)">Sales records</span><div className="max-w-60"><InboxSelect label="Sales records" value={advanced.linked || "ALL"} onChange={value => setAdvanced({ ...advanced, linked: value as InboxFilters["linked"] })} options={[["ALL", "All emails"], ["LINKED", "Linked to sales"], ["UNLINKED", "Not linked yet"]]} /></div>
          </div>
          <label className="mt-4 flex w-fit cursor-pointer items-center gap-2 text-sm text-(--gm-muted)"><input type="checkbox" checked={!!advanced.attachment} onChange={event => setAdvanced({ ...advanced, attachment: event.target.checked })} className="size-4 accent-(--gm-primary)" />Has attachment</label>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button type="button" className="h-9 rounded-full px-4 text-sm font-medium text-(--gm-primary) hover:bg-(--gm-primary)/8" onClick={() => setAdvanced({ ...initialFilters, mailbox: mailboxFilter, read: filters.read, starred: filters.starred, salesView: filters.salesView, needs: filters.needs })}>Clear filter</button>
            <button type="button" className="h-9 rounded-full bg-(--gm-primary) px-6 text-sm font-medium text-(--gm-on-primary) hover:shadow" onClick={() => { if (openId) closeMessage(); setSearchText(advanced.search || ""); change({ ...advanced }); setAdvanced(null); }}>Search</button>
          </div>
        </div>}
      </form>
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <button type="button" className={cn(gmailIconButton, "hidden sm:inline-flex")} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={() => setShortcutsOpen(true)}><Keyboard /></button>
        <button type="button" className={gmailIconButton} aria-label={theme === "light" ? "Use dark theme" : "Use light theme"} title={theme === "light" ? "Dark theme" : "Light theme"} onClick={toggleTheme}>{theme === "light" ? <Moon /> : <Sun />}</button>
        <GmailInboxSettings />
        {inView[0] ? <span title={`${inView.length > 1 ? "Gmail accounts" : "Gmail account"}\n${inView.map(mailbox => mailbox.email).join("\n")}`} className="ml-1 hidden rounded-full p-1 hover:bg-(--gm-text)/8 sm:inline-flex"><MailAvatar name={inView[0].email} seed={inView[0].email} size={32} /></span> : null}
      </div>
    </header>
    <div className="flex min-h-0 flex-1">
      <nav aria-label="Mail folders" className={cn("hidden shrink-0 overflow-y-auto pr-2 [scrollbar-width:thin] md:block", navCollapsed ? "w-[72px]" : "w-[256px]")}>{navigation(navCollapsed)}</nav>
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-(--gm-surface) md:mb-4 md:mr-4 md:rounded-2xl">
        {openId ? <GmailConversationPane key={openId} id={openId} mailboxes={mailboxes} row={row} position={position}
          onBack={closeMessage} onNavigate={navigate} onChanged={reload} onPatch={patch => patchUntilSaved([openId], patch)} onOpened={() => { if (unreadOpened.current) void refreshState(); }} onDetachDraft={compose} /> : list}
      </main>
    </div>
    <Sheet open={navOpen} onOpenChange={setNavOpen}>
      <SheetContent side="left" className="w-[280px] border-(--gm-border) bg-(--gm-app) p-0 pt-4 text-(--gm-text)">
        <SheetHeader className="sr-only"><SheetTitle>Mail folders</SheetTitle></SheetHeader>
        <div className="flex items-center gap-2 px-6 pb-3"><span className="inline-flex size-8 items-center justify-center rounded-lg bg-(--gm-primary) text-(--gm-on-primary)"><Mail className="size-[18px]" aria-hidden="true" /></span><span className="text-[22px] text-(--gm-muted)">Mail</span></div>
        {navigation(false)}
      </SheetContent>
    </Sheet>
    {!openId && !drafts.length && <button type="button" onClick={() => compose()} className="fixed bottom-6 right-6 z-30 inline-flex h-14 items-center gap-3 rounded-2xl bg-(--gm-compose) px-5 text-sm font-medium text-(--gm-compose-text) shadow-[0_1px_3px_1px_rgba(0,0,0,.15),0_1px_2px_rgba(0,0,0,.3)] md:hidden"><Pencil className="size-5" />Compose</button>}
    {drafts.length > 0 && <div className="pointer-events-none fixed bottom-0 right-0 z-50 flex items-end gap-4 sm:right-16">
      {drafts.map(draft => <ComposeWindow key={draft.key} draft={draft} mailboxes={mailboxes} onSend={sendDraft} onClose={() => setDrafts(previous => previous.filter(item => item.key !== draft.key))} />)}
    </div>}
    <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>Keyboard shortcuts</DialogTitle><DialogDescription>Shortcuts work when you are not typing in a field.</DialogDescription></DialogHeader>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm [&_kbd]:!bg-[#f8f9fa] [&_kbd]:!text-[#1f1f1f]">{shortcuts.map(([keys, action]) => <div key={keys} className="contents"><dt><kbd className="rounded border border-(--gm-border) bg-(--gm-read) px-1.5 py-0.5 font-mono text-xs text-(--gm-text)">{keys}</kbd></dt><dd className="text-(--gm-muted)">{action}</dd></div>)}</dl>
      </DialogContent>
    </Dialog>
  </div>;
}
