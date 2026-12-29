"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { ChevronDown, Forward, Maximize2, Minimize2, Minus, MoreHorizontal, Paperclip, Reply, ReplyAll, Trash2, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { defaultQuotationMessage } from "@/lib/quotations/emailMessage";
import { cn } from "@/lib/utils";
import { addressesIn, gmailIconButton, gmailMenu, validAddress } from "./gmailUi";
import { fileSize } from "./GmailInboxControls";
import type { GmailMailbox } from "@/lib/actions/dashboard/gmail/inboxActions";

export type ComposeMode = "NEW" | "REPLY" | "REPLY_ALL" | "FORWARD";
export type ComposeDraft = {
  /** The mailbox this is sent from. */
  mailboxId?: string;
  key: string; mode: ComposeMode; notificationId?: string; messageId?: string;
  to: string[]; cc: string[]; bcc: string[]; subject: string; body: string;
  quote: { attribution: string; text: string } | null;
  forwardFiles: number; includeForwardFiles: boolean; files: File[];
};

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const companySignature = (() => { const text = defaultQuotationMessage(""); const start = text.indexOf("Best regards"); return start < 0 ? "" : text.slice(start); })();
export const signatureBody = () => companySignature ? `\n\n${companySignature}` : "";
export const newDraft = (patch: Partial<ComposeDraft> = {}): ComposeDraft => ({
  key: crypto.randomUUID(), mode: "NEW", to: [], cc: [], bcc: [], subject: "", body: signatureBody(), quote: null,
  forwardFiles: 0, includeForwardFiles: true, files: [], ...patch,
});

let pendingSends = 0;
const warnBeforeLeaving = (event: BeforeUnloadEvent) => { event.preventDefault(); };

/** Gmail-style send: a five-second Undo window, then one request that is never retried automatically. */
export function sendWithUndo(draft: ComposeDraft, callbacks: { onSent?: (result: { id: string; threadId: string | null }) => void; onRestore: (draft: ComposeDraft) => void }) {
  let cancelled = false;
  pendingSends += 1;
  if (pendingSends === 1) window.addEventListener("beforeunload", warnBeforeLeaving);
  const finish = () => { pendingSends -= 1; if (pendingSends === 0) window.removeEventListener("beforeunload", warnBeforeLeaving); };
  const queued = toast("Sending…", { duration: 5000, action: { label: "Undo", onClick: () => { cancelled = true; finish(); toast("Sending undone."); callbacks.onRestore(draft); } } });
  window.setTimeout(async () => {
    if (cancelled) return;
    toast.dismiss(queued);
    const progress = toast.loading("Sending…");
    try {
      const form = new FormData();
      form.set("payload", JSON.stringify({
        mode: draft.mode, mailboxId: draft.mailboxId, notificationId: draft.notificationId, messageId: draft.messageId, to: draft.to, cc: draft.cc, bcc: draft.bcc,
        subject: draft.subject, body: draft.body, quote: draft.quote, forwardAttachments: draft.mode === "FORWARD" && draft.includeForwardFiles && draft.forwardFiles > 0,
      }));
      for (const file of draft.files) form.append("files", file);
      const response = await fetch("/api/gmail/send", { method: "POST", body: form });
      const result = await response.json().catch(() => null) as { ok?: boolean; message?: string; id?: string; threadId?: string | null } | null;
      if (!response.ok || !result?.ok || !result.id) throw new Error(result?.message || "Could not send this message. Check your Gmail Sent folder before trying again.");
      toast.success("Message sent.", { id: progress });
      callbacks.onSent?.({ id: result.id, threadId: result.threadId ?? null });
    } catch (error) {
      toast.error(error instanceof Error && error.message !== "Failed to fetch" ? error.message : "Gmail did not confirm the send. Check your Gmail Sent folder before sending again.", { id: progress, duration: 12_000 });
      callbacks.onRestore(draft);
    } finally { finish(); }
  }, 5000);
}

function RecipientField({ label, values, onChange, autoFocus, trailing }: { label: string; values: string[]; onChange: (values: string[]) => void; autoFocus?: boolean; trailing?: ReactNode }) {
  const [text, setText] = useState("");
  const commit = (value = text) => {
    const found = addressesIn(value);
    // Unrecognised text stays visible as a red chip instead of disappearing.
    const tokens = found.length ? found : value.split(/[,;\s]+/).map(part => part.trim()).filter(Boolean);
    const next = [...new Set([...values, ...tokens])];
    if (next.length !== values.length) onChange(next);
    setText("");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (["Enter", ",", ";", "Tab"].includes(event.key) && text.trim()) { event.preventDefault(); commit(); }
    else if (event.key === "Backspace" && !text && values.length) onChange(values.slice(0, -1));
  };
  return <div className="flex min-h-10 items-center gap-2 border-b border-(--gm-border) py-1 text-sm">
    <span className="shrink-0 text-(--gm-muted)">{label}</span>
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
      {values.map(address => <span key={address} className={cn("inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 pl-2.5 pr-1 text-[13px]", validAddress(address) ? "border-(--gm-border) bg-(--gm-surface)" : "border-[#d93025] bg-[#fce8e6] text-[#b3261e]")}>
        <span className="truncate">{address}</span>
        <button type="button" aria-label={`Remove ${address}`} className="rounded-full p-0.5 hover:bg-(--gm-text)/10" onClick={() => onChange(values.filter(value => value !== address))}><X className="size-3.5" /></button>
      </span>)}
      <input aria-label={label === "To" ? "To recipients" : `${label} recipients`} autoFocus={autoFocus} value={text} onChange={event => {
          // Everything before the last comma or semicolon becomes chips; the rest keeps being typed.
          const value = event.target.value;
          const split = Math.max(value.lastIndexOf(","), value.lastIndexOf(";"));
          if (split < 0) { setText(value); return; }
          commit(value.slice(0, split));
          setText(value.slice(split + 1).trimStart());
        }}
        onKeyDown={onKeyDown} onBlur={() => text.trim() && commit()} onPaste={event => { const pasted = event.clipboardData.getData("text"); if (addressesIn(pasted).length > 1) { event.preventDefault(); commit(pasted); } }}
        className="h-7 min-w-24 flex-1 bg-transparent outline-none" type="text" inputMode="email" autoComplete="email" spellCheck={false} />
    </div>
    {trailing}
  </div>;
}

const modeIcon = { NEW: Reply, REPLY: Reply, REPLY_ALL: ReplyAll, FORWARD: Forward } as const;
const modeLabel = { NEW: "New message", REPLY: "Reply", REPLY_ALL: "Reply all", FORWARD: "Forward" } as const;

export function GmailComposer({ draft, mailboxes, variant, onSend, onDiscard, onModeChange, onDirty }: {
  draft: ComposeDraft; mailboxes: GmailMailbox[]; variant: "inline" | "window";
  onSend: (draft: ComposeDraft) => void; onDiscard: () => void; onModeChange?: (mode: Exclude<ComposeMode, "NEW">, draft: ComposeDraft) => void; onDirty?: (draft: ComposeDraft) => void;
}) {
  const [state, setState] = useState(draft);
  const [showCc, setShowCc] = useState(draft.cc.length > 0);
  const [showBcc, setShowBcc] = useState(draft.bcc.length > 0);
  const [showQuote, setShowQuote] = useState(draft.mode === "FORWARD");
  const fromId = useId();
  const files = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const dirty = useRef(onDirty);
  useEffect(() => { dirty.current = onDirty; });
  useEffect(() => { setState(draft); setShowCc(draft.cc.length > 0); setShowBcc(draft.bcc.length > 0); }, [draft]);
  useEffect(() => { dirty.current?.(state); }, [state]);
  useEffect(() => {
    if (draft.mode === "NEW" || draft.to.length === 0) return;
    body.current?.focus(); body.current?.setSelectionRange(0, 0);
  }, [draft]);
  const patch = (value: Partial<ComposeDraft>) => setState(previous => ({ ...previous, ...value }));
  const sender = mailboxes.find(mailbox => mailbox.id === state.mailboxId) ?? (state.mode === "NEW" ? mailboxes[0] : undefined);
  const canSend = !!sender?.canSend;
  const isReply = state.mode === "REPLY" || state.mode === "REPLY_ALL";

  const send = () => {
    if (!canSend) { toast.error(sender ? `Reconnect ${sender.email} from mailbox settings and allow sending first.` : "Connect Gmail before sending email."); return; }
    const all = [...state.to, ...state.cc, ...state.bcc];
    if (!all.length) { toast.error("Please specify at least one recipient."); return; }
    const invalid = all.find(address => !validAddress(address));
    if (invalid) { toast.error(`The address "${invalid}" was not recognised. Please make sure that all addresses are properly formed.`); return; }
    if (!state.subject.trim() && !state.body.trim() && !window.confirm("Send this message without a subject or text in the body?")) return;
    if (state.subject.trim() === "" && state.body.trim() && !window.confirm("Send this message without a subject?")) return;
    onSend({ ...state, mailboxId: sender?.id });
  };
  const attach = (list: FileList | null) => {
    if (!list?.length) return;
    const next = [...state.files, ...Array.from(list)];
    if (next.length > 10) { toast.error("Attach up to 10 files."); return; }
    if (next.reduce((total, file) => total + file.size, 0) > MAX_UPLOAD_BYTES) { toast.error("Attachments are limited to 4 MB in total here. Share larger files from Gmail."); return; }
    patch({ files: next });
  };
  const ModeIcon = modeIcon[state.mode];

  return <form className={cn("flex min-h-0 flex-col", variant === "window" && "flex-1")} onSubmit={event => { event.preventDefault(); send(); }}
    onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); send(); } }}>
    <div className="px-4">
      {mailboxes.length > 1 && <div className="flex min-h-10 items-center gap-2 border-b border-(--gm-border) py-1 text-sm">
        <label htmlFor={fromId} className="shrink-0 text-(--gm-muted)">From</label>
        {state.mode === "NEW" ? <select id={fromId} value={sender?.id ?? ""} onChange={event => patch({ mailboxId: event.target.value })} className="h-7 min-w-0 flex-1 cursor-pointer truncate bg-(--gm-surface) text-(--gm-text) outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary)">
          {mailboxes.map(mailbox => <option key={mailbox.id} value={mailbox.id}>{mailbox.email}</option>)}
        </select> : <output id={fromId} className="min-w-0 flex-1 truncate">{sender?.email}</output>}
      </div>}
      {variant === "inline" && onModeChange ? <div className="flex items-center gap-2 pt-2">
        <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label="Type of response" className="inline-flex h-8 items-center gap-0.5 rounded px-1 text-(--gm-muted) hover:bg-(--gm-text)/5"><ModeIcon className="size-[18px]" /><ChevronDown className="size-3.5" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className={gmailMenu}><DropdownMenuGroup>
            {(["REPLY", "REPLY_ALL", "FORWARD"] as const).map(mode => { const Icon = modeIcon[mode]; return <DropdownMenuItem key={mode} onSelect={() => onModeChange(mode, state)}><Icon />{modeLabel[mode]}</DropdownMenuItem>; })}
          </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
        <div className="min-w-0 flex-1"><RecipientField label="To" values={state.to} onChange={to => patch({ to })} autoFocus={state.mode === "FORWARD"} trailing={<CcToggles showCc={showCc} showBcc={showBcc} onCc={() => setShowCc(true)} onBcc={() => setShowBcc(true)} />} /></div>
      </div> : <RecipientField label="To" values={state.to} onChange={to => patch({ to })} autoFocus={variant === "window"} trailing={<CcToggles showCc={showCc} showBcc={showBcc} onCc={() => setShowCc(true)} onBcc={() => setShowBcc(true)} />} />}
      {showCc && <RecipientField label="Cc" values={state.cc} onChange={cc => patch({ cc })} />}
      {showBcc && <RecipientField label="Bcc" values={state.bcc} onChange={bcc => patch({ bcc })} />}
      {!isReply && <input aria-label="Subject" placeholder="Subject" value={state.subject} maxLength={990} onChange={event => patch({ subject: event.target.value.replace(/[\r\n]/g, " ") })} className="h-10 w-full border-b border-(--gm-border) bg-transparent text-sm outline-none placeholder:text-(--gm-muted)" />}
    </div>
    <div className={cn("min-h-0 px-4", variant === "window" && "flex-1 overflow-y-auto")}>
      <textarea ref={body} aria-label="Message body" value={state.body} onChange={event => patch({ body: event.target.value })} maxLength={100_000}
        className={cn("w-full resize-none bg-transparent py-3 text-sm leading-6 text-(--gm-text) outline-none [field-sizing:content]", variant === "window" ? "min-h-[200px]" : "min-h-[140px]")} />
      {state.quote && <div className="pb-2">
        <button type="button" aria-label={showQuote ? "Hide quoted text" : "Show trimmed content"} title={showQuote ? "Hide expanded content" : "Show trimmed content"} onClick={() => setShowQuote(value => !value)} className="inline-flex h-3 items-center rounded-full bg-(--gm-chip) px-1.5 hover:bg-(--gm-border)"><MoreHorizontal className="size-4 text-(--gm-muted)" /></button>
        {showQuote && <div className="mt-2 whitespace-pre-wrap break-words text-[13px] leading-5 text-(--gm-muted) [overflow-wrap:anywhere]">
          {state.mode === "FORWARD" ? <>{state.quote.attribution}{"\n\n"}{state.quote.text}</> : <>{state.quote.attribution}<blockquote className="ml-1 mt-1 border-l border-[#ccc] pl-3">{state.quote.text}</blockquote></>}
        </div>}
      </div>}
      {(state.files.length > 0 || (state.mode === "FORWARD" && state.forwardFiles > 0)) && <ul className="flex flex-col gap-1.5 pb-3">
        {state.mode === "FORWARD" && state.forwardFiles > 0 && <li><label className="flex w-fit items-center gap-2 rounded bg-(--gm-read) px-3 py-1.5 text-[13px]"><input type="checkbox" checked={state.includeForwardFiles} onChange={event => patch({ includeForwardFiles: event.target.checked })} className="accent-(--gm-primary)" />Include {state.forwardFiles} original {state.forwardFiles === 1 ? "attachment" : "attachments"}</label></li>}
        {state.files.map((file, index) => <li key={`${file.name}-${index}`} className="flex w-full max-w-md items-center gap-2 rounded bg-(--gm-read) px-3 py-1.5 text-[13px]">
          <span className="min-w-0 flex-1 truncate font-medium text-(--gm-primary)">{file.name}</span><span className="text-(--gm-muted)">({fileSize(file.size)})</span>
          <button type="button" aria-label={`Remove ${file.name}`} className="rounded p-0.5 hover:bg-(--gm-text)/10" onClick={() => patch({ files: state.files.filter((_, position) => position !== index) })}><X className="size-4" /></button>
        </li>)}
      </ul>}
    </div>
    <div className="flex items-center gap-1 px-4 pb-3 pt-1">
      <button type="submit" className="mr-2 inline-flex h-9 items-center rounded-full bg-(--gm-primary) px-6 text-sm font-medium text-(--gm-on-primary) shadow-sm transition-shadow hover:shadow-[0_1px_3px_1px_rgba(0,0,0,.15),0_1px_2px_rgba(0,0,0,.3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary) focus-visible:ring-offset-2">Send</button>
      <button type="button" className={cn(gmailIconButton, "size-9")} aria-label="Attach files" title="Attach files" onClick={() => files.current?.click()}><Paperclip /></button>
      <input ref={files} type="file" multiple hidden onChange={event => { attach(event.target.files); event.target.value = ""; }} />
      {!canSend && <p className="min-w-0 flex-1 truncate text-xs text-[#b3261e]" role="status">Sending isn’t allowed yet. <a className="underline" href={sender ? `/api/gmail/connect?mailbox=${sender.id}` : "/api/gmail/connect"}>Reconnect Gmail</a></p>}
      <button type="button" className={cn(gmailIconButton, "ml-auto size-9")} aria-label="Discard draft" title="Discard draft" onClick={onDiscard}><Trash2 /></button>
    </div>
    <span className="sr-only">Sending from {sender?.email}</span>
  </form>;
}

function CcToggles({ showCc, showBcc, onCc, onBcc }: { showCc: boolean; showBcc: boolean; onCc: () => void; onBcc: () => void }) {
  return <span className="flex shrink-0 gap-2 text-sm text-(--gm-muted)">
    {!showCc && <button type="button" className="hover:underline" onClick={onCc}>Cc</button>}
    {!showBcc && <button type="button" className="hover:underline" onClick={onBcc}>Bcc</button>}
  </span>;
}

/** Floating "New Message" window docked at the bottom right, like Gmail. */
export function ComposeWindow({ draft, mailboxes, onSend, onClose }: { draft: ComposeDraft; mailboxes: GmailMailbox[]; onSend: (draft: ComposeDraft) => void; onClose: () => void }) {
  const [minimized, setMinimized] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const latest = useRef(draft);
  const [heading, setHeading] = useState(draft.subject.trim() || "New Message");
  // Drafts are not saved to Gmail, so closing a message with content asks first.
  const close = () => {
    const value = latest.current;
    const empty = !value.to.length && !value.cc.length && !value.bcc.length && !value.subject.trim() && !value.files.length && value.body.trim() === signatureBody().trim();
    if (empty || window.confirm("Discard this message? Drafts are not saved.")) onClose();
  };
  return <>
    {maximized && !minimized && <div className="fixed inset-0 z-40 bg-black/50" onClick={() => setMaximized(false)} />}
    <section role="dialog" aria-label={heading} className={cn("pointer-events-auto flex flex-col overflow-hidden bg-(--gm-surface) shadow-[0_8px_10px_1px_rgba(0,0,0,.14),0_3px_14px_2px_rgba(0,0,0,.12),0_5px_5px_-3px_rgba(0,0,0,.2)]",
      maximized && !minimized ? "fixed inset-x-[4vw] bottom-[4vh] top-[4vh] z-50 rounded-xl" : "rounded-t-xl",
      !maximized && (minimized ? "w-[260px]" : "fixed inset-0 z-50 rounded-none sm:static sm:h-[min(560px,calc(100dvh-6rem))] sm:w-[520px] sm:rounded-t-xl"))}>
      <header className="flex h-10 shrink-0 cursor-pointer items-center gap-1 bg-(--gm-read) pl-4 pr-2" onClick={() => setMinimized(value => !value)}>
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-(--gm-text)">{heading}</h2>
        <button type="button" className="hidden rounded p-1 text-(--gm-muted) hover:bg-(--gm-text)/10 sm:inline-flex" aria-label={minimized ? "Restore" : "Minimise"} onClick={event => { event.stopPropagation(); setMinimized(value => !value); }}><Minus className="size-4" /></button>
        <button type="button" className="hidden rounded p-1 text-(--gm-muted) hover:bg-(--gm-text)/10 sm:inline-flex" aria-label={maximized ? "Exit full screen" : "Full screen"} onClick={event => { event.stopPropagation(); setMinimized(false); setMaximized(value => !value); }}>{maximized ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</button>
        <button type="button" className="rounded p-1 text-(--gm-muted) hover:bg-(--gm-text)/10" aria-label="Close" onClick={event => { event.stopPropagation(); close(); }}><X className="size-4" /></button>
      </header>
      <div className={cn("flex min-h-0 flex-1 flex-col", minimized && "hidden")}>
        <GmailComposer draft={draft} mailboxes={mailboxes} variant="window" onSend={onSend} onDiscard={onClose}
          onDirty={value => { latest.current = value; setHeading(value.subject.trim() || "New Message"); }} />
      </div>
    </section>
  </>;
}
