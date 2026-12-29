"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  ArrowLeft, Briefcase, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Download, EllipsisVertical, Eye, ExternalLink,
  FileImage, FileText, File as FileIcon, Forward, Mail, Reply, ReplyAll, RotateCw, Star, Tag, X,
} from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { getGmailReplyDefaultsAction, updateGmailMessageAction, type GmailConversation, type GmailBulkPatch } from "@/lib/actions/dashboard/gmail/messageActions";
import { replyDefaults } from "@/lib/gmail/replyDefaults";
import { cn } from "@/lib/utils";
import { useGmailNotifications } from "./GmailNotificationsProvider";
import { mailRequest } from "./mailClient";
import { mailCategories, mailCategoryLabels, type MailCategory } from "@/lib/gmail/category";
import type { GmailMailbox } from "@/lib/actions/dashboard/gmail/inboxActions";
import { setGmailCategoryAction } from "@/lib/actions/dashboard/gmail/draftActions";
import { GmailDraftSuggestion } from "./GmailDraftSuggestion";
import { GmailSalesLinksPanel } from "./GmailSalesLinksPanel";
import { GmailPdfOrderImport } from "./GmailPdfOrderImport";
import { attachmentUrl, fileSize } from "./GmailInboxControls";
import { GmailComposer, newDraft, sendWithUndo, signatureBody, type ComposeDraft, type ComposeMode } from "./GmailComposer";
import {
  addressesIn, categoryColor, CategoryTag, fullDate, gmailControls, gmailIconButton, gmailMenu, gmailPillButton, ignoreShortcut, MailAvatar, MailLabel, messageDate, recipientSummary, senderParts, splitQuoted, statusLabel, statusTone,
} from "./gmailUi";

type Message = GmailConversation["messages"][number];
type Attachment = Message["attachments"][number];
type ReplyMode = Exclude<ComposeMode, "NEW">;
export type ConversationRow = { links: string[]; status: "NEW" | "IN_PROGRESS" | "DONE"; starred: boolean };

/** Formatted email in a script-free sandbox, sized to its content like Gmail's reader. */
function FormattedBody({ html, title, showQuoted }: { html: string; title: string; showQuoted: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(120);
  const style = `<base target="_blank"><style>html,body{overflow:hidden}body{padding:0 0 4px!important;margin:0;font-size:14px;color:#222}${showQuoted ? "" : ".gmail_quote,.gmail_extra,blockquote[type=cite],#divRplyFwdMsg,#divRplyFwdMsg~*,div[id^=appendonsend]~*{display:none!important}"}</style>`;
  const document = html.includes("</head>") ? html.replace("</head>", `${style}</head>`) : `${style}${html}`;
  const measure = useCallback(() => {
    const body = frame.current?.contentDocument?.documentElement;
    if (body) setHeight(Math.max(40, Math.ceil(body.scrollHeight)));
  }, []);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let observer: ResizeObserver | undefined;
    // Keys pressed after clicking inside the email still reach the inbox shortcuts.
    const forward = (event: KeyboardEvent) => { window.dispatchEvent(new KeyboardEvent("keydown", { key: event.key, shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey })); };
    const attach = () => {
      measure();
      element.contentDocument?.removeEventListener("keydown", forward);
      element.contentDocument?.addEventListener("keydown", forward);
      const root = element.contentDocument?.body;
      if (root && typeof ResizeObserver !== "undefined") { observer?.disconnect(); observer = new ResizeObserver(measure); observer.observe(root); }
    };
    element.addEventListener("load", attach);
    attach();
    return () => { element.removeEventListener("load", attach); element.contentDocument?.removeEventListener("keydown", forward); observer?.disconnect(); };
  }, [measure, document]);
  // allow-same-origin only lets this page measure the frame; scripts stay disabled by the sandbox and the email's CSP.
  return <iframe ref={frame} title={`Email: ${title}`} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={document} style={{ height }} className="block w-full rounded border-0 bg-white" />;
}

function AttachmentTile({ file, id, message, onPreview, onCreated }: { file: Attachment; id: string; message: Message; onPreview: (file: Attachment) => void; onCreated: () => void }) {
  const pdf = file.mimeType === "application/pdf" || file.filename.toLowerCase().endsWith(".pdf");
  const image = file.mimeType.startsWith("image/");
  const Icon = pdf ? FileText : image ? FileImage : FileIcon;
  const color = pdf ? "#ea4335" : image ? "#34a853" : "#4285f4";
  return <li className="flex w-[180px] flex-col gap-1.5">
    <div className="group relative h-[120px] overflow-hidden rounded-lg border border-(--gm-border) bg-(--gm-read)">
      <div className="flex h-[84px] items-center justify-center"><Icon className="size-10" style={{ color }} aria-hidden="true" /></div>
      <div className="flex h-9 items-center gap-2 border-t border-(--gm-border) bg-(--gm-surface) px-2">
        <span className="rounded-sm px-1 text-[10px] font-bold leading-4 text-white" style={{ background: color }}>{(file.filename.split(".").pop() || "file").slice(0, 4).toUpperCase()}</span>
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-(--gm-text)">{file.filename}</span>
      </div>
      <div className="absolute inset-0 flex flex-col justify-between bg-[#202124]/75 p-3 text-white opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
        <div className="min-w-0"><p className="line-clamp-2 break-all text-xs font-medium">{file.filename}</p><p className="text-xs text-white/80">{fileSize(file.size)}</p></div>
        <div className="flex justify-end gap-1">
          {file.previewable && <button type="button" aria-label={`View ${file.filename}`} title="View" onClick={() => onPreview(file)} className="inline-flex size-8 items-center justify-center rounded-full bg-white/15 hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><Eye className="size-4" /></button>}
          <a aria-label={`Download ${file.filename}`} title="Download" href={attachmentUrl(id, message.messageId, file.partId)} target="_blank" rel="noopener noreferrer" className="inline-flex size-8 items-center justify-center rounded-full bg-white/15 hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><Download className="size-4" /></a>
        </div>
      </div>
    </div>
    {pdf && <div className="[&_button]:border-(--gm-outline) [&_button]:bg-transparent [&_button]:text-(--gm-primary) [&_button]:shadow-none [&_button]:h-8 [&_button]:w-full [&_button]:rounded-full [&_button]:text-xs"><GmailPdfOrderImport id={id} messageId={message.messageId} partId={file.partId} filename={file.filename} onCreated={onCreated} /></div>}
  </li>;
}

function AttachmentViewer({ id, message, file, onClose }: { id: string; message: Message; file: Attachment; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const source = attachmentUrl(id, message.messageId, file.partId, true);
  return <div role="dialog" aria-modal="true" aria-label={`Preview of ${file.filename}`} className="fixed inset-0 z-[70] flex flex-col bg-[#202124]/95 text-white">
    <header className="flex h-14 shrink-0 items-center gap-3 px-4">
      <button type="button" aria-label="Close preview" onClick={onClose} className="inline-flex size-10 items-center justify-center rounded-full hover:bg-white/10"><ArrowLeft className="size-5" /></button>
      <p className="min-w-0 flex-1 truncate text-sm font-medium">{file.filename}</p>
      <a href={attachmentUrl(id, message.messageId, file.partId)} target="_blank" rel="noopener noreferrer" aria-label="Download" className="inline-flex size-10 items-center justify-center rounded-full hover:bg-white/10"><Download className="size-5" /></a>
      <button type="button" aria-label="Close preview" onClick={onClose} className="inline-flex size-10 items-center justify-center rounded-full hover:bg-white/10"><X className="size-5" /></button>
    </header>
    <div className="flex min-h-0 flex-1 items-center justify-center p-4 pt-0" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {file.mimeType.startsWith("image/") ? <img src={source} alt={file.filename} className="max-h-full max-w-full object-contain" />
        : <iframe title={`Preview of ${file.filename}`} src={source} referrerPolicy="no-referrer" className="h-full w-full max-w-5xl rounded bg-white" />}
    </div>
  </div>;
}

function ExpandedMessage({ message, canReply, id, mailbox, gmailUrl, onCollapse, onReply, onCreated }: {
  message: Message; canReply: boolean; id: string; mailbox: string; gmailUrl: string; onCollapse?: () => void; onReply: (mode: ReplyMode) => void; onCreated: () => void;
}) {
  const sender = senderParts(message.sender);
  const [plain, setPlain] = useState(!message.bodyDocument);
  const [showQuoted, setShowQuoted] = useState(false);
  const [preview, setPreview] = useState<Attachment | null>(null);
  const text = splitQuoted(message.bodyText || "");
  const hasQuote = plain ? !!text.quoted : /gmail_quote|blockquote|divRplyFwdMsg|appendonsend/i.test(message.bodyDocument);
  const many = addressesIn(`${message.to},${message.cc}`).filter(address => address !== mailbox.toLowerCase()).length > 1;
  return <div className="flex gap-3 px-4 pb-2 pt-4 sm:px-6">
    <MailAvatar name={sender.name} seed={sender.email} />
    <div className="min-w-0 flex-1">
      <div className="flex items-start gap-1">
        <div className={cn("min-w-0 flex-1", onCollapse && "cursor-pointer")} onClick={event => { if (onCollapse && !(event.target as Element).closest("button, a")) onCollapse(); }}>
          <p className="truncate text-sm"><span className="font-semibold text-(--gm-text)">{sender.name}</span>{sender.email && sender.email !== sender.name && <span className="ml-1 text-xs text-(--gm-muted)">&lt;{sender.email}&gt;</span>}</p>
          <Popover><PopoverTrigger asChild><button type="button" className="!bg-transparent inline-flex max-w-full items-center gap-0.5 text-xs text-(--gm-muted) hover:text-(--gm-text)"><span className="truncate">to {recipientSummary(message.to, mailbox)}{message.cc ? `, ${recipientSummary(message.cc, mailbox)}` : ""}</span><ChevronDown className="size-3.5 shrink-0" /></button></PopoverTrigger>
            <PopoverContent align="start" className={cn("w-[min(480px,calc(100vw-2rem))] text-xs", gmailMenu)}>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 [&_dd]:break-words [&_dd]:[overflow-wrap:anywhere] [&_dt]:text-right [&_dt]:text-(--gm-muted)">
                <dt>from:</dt><dd><span className="font-semibold">{sender.name}</span> {sender.email && `<${sender.email}>`}</dd>
                <dt>to:</dt><dd>{message.to || "—"}</dd>
                {message.cc && <><dt>cc:</dt><dd>{message.cc}</dd></>}
                <dt>date:</dt><dd>{fullDate(message.receivedAt)}</dd>
                <dt>subject:</dt><dd>{message.subject}</dd>
              </dl>
            </PopoverContent></Popover>
        </div>
        <time dateTime={message.receivedAt} className="hidden shrink-0 whitespace-nowrap pt-0.5 text-xs text-(--gm-muted) md:block">{messageDate(message.receivedAt)}</time>
        <button type="button" className={cn(gmailIconButton, "size-8 [&_svg]:size-[18px]")} disabled={!canReply} aria-label="Reply" title="Reply" onClick={() => onReply("REPLY")}><Reply /></button>
        <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className={cn(gmailIconButton, "size-8 [&_svg]:size-[18px]")} aria-label="More message actions"><EllipsisVertical /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className={gmailMenu}><DropdownMenuGroup>
            <DropdownMenuItem disabled={!canReply} onSelect={() => onReply("REPLY")}><Reply />Reply</DropdownMenuItem>
            {many && <DropdownMenuItem disabled={!canReply} onSelect={() => onReply("REPLY_ALL")}><ReplyAll />Reply all</DropdownMenuItem>}
            <DropdownMenuItem disabled={!canReply} onSelect={() => onReply("FORWARD")}><Forward />Forward</DropdownMenuItem>
          </DropdownMenuGroup><DropdownMenuSeparator /><DropdownMenuGroup>
            {message.bodyDocument && <DropdownMenuItem onSelect={() => setPlain(value => !value)}>{plain ? "Show original formatting" : "Show plain text"}</DropdownMenuItem>}
            <DropdownMenuItem asChild><a href={gmailUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />Open in Gmail</a></DropdownMenuItem>
          </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
      </div>
      <time dateTime={message.receivedAt} className="block text-xs text-(--gm-muted) md:hidden">{messageDate(message.receivedAt)}</time>
      <div className="mt-4 min-w-0">
        {plain ? <div className="whitespace-pre-wrap break-words text-sm leading-6 text-(--gm-text) [overflow-wrap:anywhere]">{(showQuoted ? message.bodyText : text.main) || <span className="text-(--gm-muted)">This message has no readable text. Check its attachments or open it in Gmail.</span>}</div>
          : <FormattedBody html={message.bodyDocument} title={message.subject} showQuoted={showQuoted} />}
        {hasQuote && <button type="button" aria-label={showQuoted ? "Hide expanded content" : "Show trimmed content"} title={showQuoted ? "Hide expanded content" : "Show trimmed content"} onClick={() => setShowQuoted(value => !value)} className="mt-2 inline-flex h-3 items-center rounded-full bg-(--gm-chip) px-1.5 hover:bg-(--gm-border)"><span className="text-[13px] leading-none tracking-widest text-(--gm-muted)">···</span></button>}
      </div>
      {message.attachments.length > 0 && <section aria-label="Attachments" className="mt-5 border-t border-(--gm-border) pt-4">
        <h3 className="text-sm font-medium text-(--gm-muted)">{message.attachments.length === 1 ? "One attachment" : `${message.attachments.length} attachments`}</h3>
        <ul className="mt-3 flex flex-wrap gap-3">{message.attachments.map(file => <AttachmentTile key={file.partId} file={file} id={id} message={message} onPreview={setPreview} onCreated={onCreated} />)}</ul>
      </section>}
    </div>
    {preview && <AttachmentViewer id={id} message={message} file={preview} onClose={() => setPreview(null)} />}
  </div>;
}

function CollapsedMessage({ message, onExpand }: { message: Message; onExpand: () => void }) {
  const sender = senderParts(message.sender);
  return <button type="button" onClick={onExpand} className="flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left hover:bg-(--gm-read) focus-visible:bg-(--gm-read) focus-visible:outline-none sm:px-6">
    <MailAvatar name={sender.name} seed={sender.email} />
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-4">
      <span className="truncate text-sm font-semibold text-(--gm-text) md:w-44 md:shrink-0">{sender.name}</span>
      <span className="truncate text-sm text-(--gm-muted)">{message.snippet || splitQuoted(message.bodyText).main.slice(0, 200)}</span>
    </span>
    <time dateTime={message.receivedAt} className="shrink-0 self-start whitespace-nowrap pt-0.5 text-xs text-(--gm-muted) md:self-center">{messageDate(message.receivedAt).replace(/ \(.*\)$/, "")}</time>
  </button>;
}

export function GmailConversationPane({ id, mailboxes, row, position, onBack, onNavigate, onChanged, onPatch, onOpened, onDetachDraft }: {
  id: string; mailboxes: GmailMailbox[]; row?: ConversationRow;
  position: { index: number; total: number; hasNewer: boolean; hasOlder: boolean };
  onBack: () => void; onNavigate: (direction: "newer" | "older") => void; onChanged: () => void; onPatch: (patch: GmailBulkPatch) => () => void; onOpened: () => void; onDetachDraft: (draft: ComposeDraft) => void;
}) {
  const { cache } = useGmailNotifications();
  const [data, setData] = useState<GmailConversation | null>(() => cache.conversations.get(id) ?? null);
  // Replies always leave from the address the customer wrote to.
  const mailbox = data?.email ?? "";
  const mailboxId = data?.mailboxId;
  const [error, setError] = useState<string | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [noteEdit, setNoteEdit] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [salesRevision, setSalesRevision] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(data?.messages.slice(-1).map(message => message.messageId)));
  const [showAll, setShowAll] = useState(false);
  const [panel, setPanel] = useState(true);
  const [composer, setComposer] = useState<ComposeDraft | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [pending, startTransition] = useTransition();
  const composerRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  // Changes made here win over a response that was requested before them.
  const local = useRef<{ starred?: boolean; status?: GmailConversation["status"]; internalNote?: string; category?: string }>({});
  const opened = useRef<Promise<unknown>>(Promise.resolve());
  const onOpenedRef = useRef(onOpened);
  useEffect(() => { onOpenedRef.current = onOpened; });
  useEffect(() => {
    const controller = new AbortController();
    const show = (result: GmailConversation) => {
      const next = { ...result, ...local.current };
      cache.setConversation(id, next);
      if (controller.signal.aborted) return;
      setData(next); setError(null);
      const last = next.messages.at(-1)?.messageId;
      if (last) setExpanded(previous => previous.has(last) ? previous : new Set([...previous, last]));
    };
    let complete = false;
    // The stored copy and the live conversation are requested together; whichever arrives first is shown.
    const stored = revision > 0 || cache.conversations.has(id) ? Promise.resolve(null)
      : mailRequest({ op: "saved", id }, controller.signal).then(result => { if (result && !complete) show(result); return result; }).catch(() => null);
    opened.current = mailRequest({ op: "open", id, refresh: revision > 0 }).then(result => {
      complete = true;
      show(result);
      if (controller.signal.aborted) return;
      setCheckFailed(false);
      onOpenedRef.current();
    }).catch(async () => {
      await stored;
      if (controller.signal.aborted) return;
      if (cache.conversations.has(id)) setCheckFailed(true);
      else setError("Could not open this conversation. Fetch mail and try again, or reconnect Gmail if its access has expired.");
    });
    return () => controller.abort();
  }, [id, revision, cache]);

  const update = useCallback((patch: Parameters<typeof updateGmailMessageAction>[1], done?: string) => {
    const { read, ...values } = patch;
    const { internalNote, ...listed } = patch;
    const before = cache.conversations.get(id);
    const apply = (change: typeof values) => {
      local.current = { ...local.current, ...change };
      const current = cache.conversations.get(id);
      if (current) cache.setConversation(id, { ...current, ...change });
      setData(previous => previous ? { ...previous, ...change } : previous);
    };
    apply(values);
    const saved = onPatch(listed);
    // The change above is shown at once; React would hold it back until the save finished inside the transition.
    startTransition(async () => { try {
      // Opening marks the email as read, so "unread" has to be saved after it.
      if (read === false) await opened.current;
      await updateGmailMessageAction(id, patch);
      if (internalNote !== undefined) setNoteEdit(null);
      saved();
      onChanged();
      if (done) toast(done);
    } catch {
      if (before) apply(Object.fromEntries(Object.keys(values).map(key => [key, before[key as keyof typeof values]])) as typeof values);
      saved();
      onChanged();
      toast.error("Could not save this change. Please try again.");
    } });
  }, [id, cache, onChanged, onPatch]);

  const changeCategory = (category: MailCategory) => {
    const before = data?.category ?? null;
    const apply = (value: string | null) => {
      local.current = { ...local.current, category: value ?? undefined };
      cache.patch([id], { category: value });
      setData(previous => previous ? { ...previous, category: value } : previous);
    };
    apply(category);
    startTransition(async () => {
      try { await setGmailCategoryAction(id, category); setSalesRevision(value => value + 1); }
      catch { apply(before); toast.error("Could not change the tag. Please try again."); }
      onChanged();
    });
  };

  const startReply = useCallback(async (mode: ReplyMode, message: Message, keep?: ComposeDraft) => {
    let defaults: { to: string[]; cc: string[]; subject: string };
    // Header copies are cut at 2,000 characters; ask the server when one may be incomplete or was saved without Reply-To.
    const known = message.replyTo !== undefined && [message.to, message.cc, message.replyTo].every(value => value.length < 2000);
    if (known) defaults = replyDefaults({ ...message, from: message.sender, replyTo: message.replyTo! }, mode, mailbox);
    else try { setPreparing(true); defaults = await getGmailReplyDefaultsAction(id, message.messageId, mode); }
    catch {
      const sender = senderParts(message.sender).email;
      const subject = message.subject || "(No subject)";
      defaults = mode === "FORWARD" ? { to: [], cc: [], subject: /^(fwd?|fw):/i.test(subject) ? subject : `Fwd: ${subject}` }
        : { to: sender ? [sender] : [], cc: [], subject: /^re:/i.test(subject) ? subject : `Re: ${subject}` };
    }
    if (!mounted.current) return;
    const quote = mode === "FORWARD"
      ? { attribution: ["---------- Forwarded message ---------", `From: ${message.sender}`, `Date: ${fullDate(message.receivedAt)}`, `Subject: ${message.subject}`, `To: ${message.to}`, ...(message.cc ? [`Cc: ${message.cc}`] : [])].join("\n").slice(0, 5000), text: message.bodyText }
      : { attribution: `On ${fullDate(message.receivedAt)}, ${message.sender.slice(0, 300)} wrote:`, text: message.bodyText };
    setComposer(newDraft({ mode, mailboxId, notificationId: id, messageId: message.messageId, to: defaults.to, cc: defaults.cc, subject: defaults.subject, quote,
      forwardFiles: mode === "FORWARD" ? message.attachments.length : 0, body: keep?.body ?? signatureBody(), files: keep?.files ?? [] }));
    setPreparing(false);
    window.requestAnimationFrame(() => composerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }, [id, mailbox, mailboxId]);

  const latest = data?.messages.at(-1);
  // Imported text is shown first; replying waits for the real recipients and files.
  const canReply = !!data && !data.partial;
  const note = noteEdit ?? data?.internalNote ?? "";
  const replyAllAvailable = !!latest && addressesIn(`${latest.to},${latest.cc}`).filter(address => address !== mailbox.toLowerCase()).length > 1;
  const send = (draft: ComposeDraft) => {
    setComposer(null);
    sendWithUndo(draft, {
      onSent: () => { if (mounted.current) { setRevision(value => value + 1); setSalesRevision(value => value + 1); } onChanged(); },
      onRestore: restored => { if (mounted.current) setComposer(restored); else onDetachDraft(restored); },
    });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (ignoreShortcut(event) || !data || !latest) return;
      const actions: Record<string, () => void> = {
        r: () => void startReply("REPLY", latest), a: () => void startReply(replyAllAvailable ? "REPLY_ALL" : "REPLY", latest), f: () => void startReply("FORWARD", latest),
        s: () => update({ starred: !data.starred }), e: () => update({ status: data.status === "DONE" ? "NEW" : "DONE" }, data.status === "DONE" ? "Conversation moved back to New." : "Conversation marked as done."),
        U: () => { update({ read: false }); onBack(); },
      };
      const action = "raf".includes(event.key) && !canReply ? undefined : actions[event.key];
      if (action && !composer) { event.preventDefault(); action(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [data, latest, composer, canReply, replyAllAvailable, startReply, update, onBack]);

  const toolbar = <div className="flex h-12 shrink-0 items-center gap-1 px-2 sm:px-3">
    <button type="button" className={gmailIconButton} aria-label="Back to Inbox" title="Back to Inbox (u)" onClick={onBack}><ArrowLeft /></button>
    {data && <>
      <span className="mx-1 h-5 w-px bg-(--gm-border)" aria-hidden="true" />
      <button type="button" className={gmailIconButton} disabled={pending} aria-label={data.status === "DONE" ? "Mark as not done" : "Mark as done"} title={data.status === "DONE" ? "Mark as not done (e)" : "Mark as done (e)"} onClick={() => update({ status: data.status === "DONE" ? "NEW" : "DONE" }, data.status === "DONE" ? "Conversation moved back to New." : "Conversation marked as done.")}><CircleCheck className={cn(data.status === "DONE" && "text-[#188038]")} /></button>
      <button type="button" className={gmailIconButton} disabled={pending} aria-label="Mark as unread" title="Mark as unread (Shift+U)" onClick={() => { update({ read: false }); onBack(); }}><Mail /></button>
      <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className={gmailIconButton} disabled={pending} aria-label="Work status" title="Work status"><Tag /></button></DropdownMenuTrigger>
        <DropdownMenuContent align="start" className={gmailMenu}><DropdownMenuLabel>Work status</DropdownMenuLabel><DropdownMenuGroup>
          {(["NEW", "IN_PROGRESS", "DONE"] as const).map(status => <DropdownMenuItem key={status} onSelect={() => update({ status })}><Check className={cn(data.status !== status && "invisible")} />{statusLabel[status]}</DropdownMenuItem>)}
        </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
      <button type="button" className={cn(gmailIconButton, "hidden sm:inline-flex")} aria-label="Refresh conversation" title="Refresh" onClick={() => setRevision(value => value + 1)}><RotateCw /></button>
    </>}
    <div className="ml-auto flex items-center gap-1">
      {position.total > 0 && <span className="hidden px-2 text-xs tabular-nums text-(--gm-muted) sm:inline">{position.index + 1} of {position.total.toLocaleString("en-IN")}</span>}
      <button type="button" className={gmailIconButton} disabled={!position.hasNewer} aria-label="Newer" title="Newer (k)" onClick={() => onNavigate("newer")}><ChevronLeft /></button>
      <button type="button" className={gmailIconButton} disabled={!position.hasOlder} aria-label="Older" title="Older (j)" onClick={() => onNavigate("older")}><ChevronRight /></button>
      <button type="button" className={cn(gmailIconButton, panel && "bg-(--gm-active) hover:bg-(--gm-active-hover)")} aria-pressed={panel} aria-label="Sales tools" title="Sales tools" onClick={() => setPanel(value => !value)}><Briefcase /></button>
    </div>
  </div>;

  if (error) return <div className="flex h-full flex-col">{toolbar}<div className="flex flex-col items-start gap-3 px-6 py-8 sm:pl-[72px]"><p role="alert" className="text-sm text-[#b3261e]">{error}</p><button type="button" className={gmailPillButton} onClick={() => { setError(null); setRevision(value => value + 1); }}>Try again</button></div></div>;
  if (!data) return <div className="flex h-full flex-col">{toolbar}<div className="flex flex-col gap-4 px-6 py-4 sm:pl-[72px]"><Skeleton className="h-7 w-2/3" /><div className="flex gap-3"><Skeleton className="size-10 rounded-full" /><div className="flex flex-1 flex-col gap-2"><Skeleton className="h-4 w-48" /><Skeleton className="h-3 w-32" /></div></div><Skeleton className="h-48 w-full" /></div></div>;

  const gmailUrl = `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(data.email)}#all/${encodeURIComponent(data.threadId)}`;
  const messages = data.messages;
  const hidden = !showAll && messages.length > 4 ? messages.slice(1, -2) : [];
  const visible = hidden.length ? [messages[0], null, ...messages.slice(-2)] : messages;
  const refreshLinks = () => { setSalesRevision(value => value + 1); onChanged(); };

  return <article className="flex h-full min-h-0 flex-col">
    {toolbar}
    <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin] xl:flex xl:overflow-hidden">
      <div className="min-w-0 xl:flex-1 xl:overflow-y-auto xl:[scrollbar-width:thin]">
        <div className="flex items-start gap-3 py-4 pl-4 pr-4 sm:pl-[72px] sm:pr-6">
          <h2 className="min-w-0 flex-1 break-words text-[22px] leading-7 text-(--gm-text) [overflow-wrap:anywhere]">{data.subject}
            <span className="ml-2 inline-flex translate-y-[-3px] flex-wrap gap-1 align-middle">
              <DropdownMenu><DropdownMenuTrigger asChild><button type="button" disabled={pending} aria-label="Change tag" title="Change tag" className="inline-flex items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary)">{data.category ? <CategoryTag category={data.category} /> : <MailLabel>Add tag</MailLabel>}</button></DropdownMenuTrigger>
                <DropdownMenuContent align="start" className={gmailMenu}><DropdownMenuLabel>Tag this email as</DropdownMenuLabel><DropdownMenuGroup>
                  {mailCategories.map(category => <DropdownMenuItem key={category} onSelect={() => changeCategory(category)}><Check className={cn(data.category !== category && "invisible")} /><span className="size-2.5 rounded-full" style={{ background: categoryColor[category] }} aria-hidden="true" />{mailCategoryLabels[category]}</DropdownMenuItem>)}
                </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
              {data.status !== "NEW" && <MailLabel tone={statusTone[data.status]}>{statusLabel[data.status]}</MailLabel>}
              {row?.links.map(link => <MailLabel key={link} tone="blue">{link}</MailLabel>)}
            </span>
          </h2>
          <button type="button" className={cn(gmailIconButton, "size-9")} disabled={pending} aria-pressed={data.starred} aria-label={data.starred ? "Unstar conversation" : "Star conversation"} title={data.starred ? "Starred (s)" : "Not starred (s)"} onClick={() => update({ starred: !data.starred })}><Star className={cn(data.starred && "fill-[#fbbc04] text-[#fbbc04]")} /></button>
          <a href={gmailUrl} target="_blank" rel="noopener noreferrer" className={cn(gmailIconButton, "size-9")} aria-label="Open in Gmail" title="Open in Gmail"><ExternalLink /></a>
        </div>
        <GmailDraftSuggestion key={`suggestion-${id}-${salesRevision}`} id={id} onChanged={refreshLinks} />
        {data.warning && <p role="status" className="mx-4 mb-3 rounded-lg bg-[#fef7e0] px-4 py-3 text-sm leading-6 text-(--gm-text) sm:ml-[72px] sm:mr-6">{data.warning}</p>}
        {checkFailed ? <p role="status" className="mx-4 mb-3 flex flex-wrap items-center gap-x-3 rounded-lg bg-[#fef7e0] px-4 py-3 text-sm leading-6 text-[#1f1f1f] sm:ml-[72px] sm:mr-6">Showing the saved copy. Gmail could not be checked for {data.partial ? "files and other messages" : "newer replies"}.<button type="button" className="font-medium text-[#0b57d0] hover:underline" onClick={() => setRevision(value => value + 1)}>Try again</button></p>
          : data.partial && <p role="status" className="px-4 pb-3 text-xs text-(--gm-muted) sm:pl-[72px]">Loading formatting, files and earlier messages…</p>}
        {data.omitted > 0 && <div className="px-4 pb-2 sm:pl-[72px]"><button type="button" className={gmailPillButton} disabled={pending} onClick={() => startTransition(async () => {
          try {
            const earlier = await mailRequest({ op: "open", id, before: data.messages[0]?.messageId });
            setData(previous => previous ? { ...previous, messages: [...new Map([...earlier.messages, ...previous.messages].map(message => [message.messageId, message])).values()], omitted: earlier.warning ? previous.omitted : earlier.omitted, warning: earlier.warning || previous.warning } : previous);
            setShowAll(true);
          } catch { toast.error("Earlier messages could not be loaded. Try again."); }
        })}>Load {data.omitted} earlier {data.omitted === 1 ? "message" : "messages"}</button></div>}
        <div className="border-t border-(--gm-border)">
          {visible.map(message => message === null
            ? <div key="gap" className="relative flex h-6 items-center border-b border-(--gm-border)">
                <button type="button" onClick={() => setShowAll(true)} aria-label={`Show ${hidden.length} older messages`} className="absolute left-4 inline-flex size-10 items-center justify-center rounded-full border border-(--gm-border) bg-(--gm-surface) text-sm font-medium text-(--gm-text) hover:bg-(--gm-border) sm:left-6">{hidden.length}</button>
              </div>
            : <div key={message.messageId} className="border-b border-(--gm-border) last:border-b-0">
                {expanded.has(message.messageId)
                  ? <ExpandedMessage key={message.bodyDocument ? "formatted" : "text"} canReply={canReply} message={message} id={id} mailbox={mailbox} gmailUrl={gmailUrl} onReply={mode => void startReply(mode, message)} onCreated={refreshLinks}
                      onCollapse={message.messageId === latest?.messageId ? undefined : () => setExpanded(previous => { const next = new Set(previous); next.delete(message.messageId); return next; })} />
                  : <CollapsedMessage message={message} onExpand={() => setExpanded(previous => new Set([...previous, message.messageId]))} />}
              </div>)}
        </div>
        <div ref={composerRef} className="pb-10 pt-4">
          {composer ? <div className="flex gap-3 px-4 sm:px-6">
            <MailAvatar name={mailbox} seed={mailbox} className="hidden sm:inline-flex" />
            <div className="min-w-0 flex-1 rounded-lg bg-(--gm-surface) shadow-[0_1px_2px_0_rgba(60,64,67,.3),0_2px_6px_2px_rgba(60,64,67,.15)]">
              <GmailComposer draft={composer} mailboxes={mailboxes} variant="inline" onSend={send} onDiscard={() => setComposer(null)}
                onModeChange={(mode, current) => { const target = messages.find(message => message.messageId === current.messageId) || latest; if (target) void startReply(mode, target, current); }} />
            </div>
          </div> : latest && <div className="flex flex-wrap gap-2 px-4 sm:pl-[72px]">
            <button type="button" className={gmailPillButton} disabled={preparing || !canReply} onClick={() => void startReply("REPLY", latest)}><Reply />Reply</button>
            {replyAllAvailable && <button type="button" className={gmailPillButton} disabled={preparing || !canReply} onClick={() => void startReply("REPLY_ALL", latest)}><ReplyAll />Reply all</button>}
            <button type="button" className={gmailPillButton} disabled={preparing || !canReply} onClick={() => void startReply("FORWARD", latest)}><Forward />Forward</button>
          </div>}
        </div>
      </div>
      <aside aria-label="Sales tools" className={cn(gmailControls, "min-w-0 border-t border-(--gm-border) bg-(--gm-surface) xl:w-[360px] xl:shrink-0 xl:overflow-y-auto xl:border-l xl:border-t-0 xl:[scrollbar-width:thin]", !panel && "hidden")}>
        <div className="flex h-12 items-center justify-between px-4"><h3 className="text-sm font-medium text-(--gm-text)">Sales tools</h3><button type="button" className={cn(gmailIconButton, "size-8 [&_svg]:size-4")} aria-label="Close sales tools" onClick={() => setPanel(false)}><X /></button></div>
        <GmailSalesLinksPanel key={`${id}-${salesRevision}`} id={id} subject={data.subject} onChanged={onChanged} />
        <section aria-label="Internal note" className="flex flex-col gap-2 px-4 py-4">
          <label htmlFor={`email-note-${id}`} className="text-sm font-medium text-(--gm-text)">Internal note</label>
          <Textarea id={`email-note-${id}`} value={note} onChange={event => setNoteEdit(event.target.value)} maxLength={10_000} rows={3} placeholder="Add a note or next action…" className="border-(--gm-border) bg-(--gm-read) text-(--gm-text)" />
          <p className="text-xs text-(--gm-muted)">Only visible to you. Never sent to the customer.</p>
          <div><button type="button" className={gmailPillButton} disabled={pending || note === data.internalNote} onClick={() => update({ internalNote: note }, "Internal note saved.")}>Save note</button></div>
        </section>
      </aside>
    </div>
  </article>;
}
