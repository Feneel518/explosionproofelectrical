import type { GmailInboxData } from "@/lib/actions/dashboard/gmail/inboxActions";
import type { GmailDraftSuggestion } from "@/lib/actions/dashboard/gmail/draftActions";
import type { GmailConversation, InboxFilters, InboxPageData } from "@/lib/actions/dashboard/gmail/messageActions";

type MailRequest =
  | { op: "list"; filters: InboxFilters }
  | { op: "saved"; id: string }
  | { op: "open"; id: string; before?: string; refresh?: boolean }
  | { op: "suggestion"; id: string }
  | { op: "prepare"; id: string; kind: "QUOTATION" | "ORDER" }
  | { op: "inbox"; sync?: boolean; rescan?: boolean };
type MailResult<T extends MailRequest> = T["op"] extends "list" ? InboxPageData : T["op"] extends "saved" ? GmailConversation | null : T["op"] extends "open" ? GmailConversation : T["op"] extends "suggestion" | "prepare" ? GmailDraftSuggestion : GmailInboxData;

export async function mailRequest<T extends MailRequest>(input: T, signal?: AbortSignal): Promise<MailResult<T>> {
  const response = await fetch("/api/gmail/mail", { method: "POST", redirect: "manual", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
  if (!response.ok) throw new Error(response.type === "opaqueredirect" ? "Your session has ended. Sign in again." : "Could not load mail.");
  return response.json();
}

/** Mail already seen in this tab. Lives in the dashboard layout, so it is dropped on sign-out or a mailbox change. */
export class MailCache {
  lists = new Map<string, InboxPageData>();
  conversations = new Map<string, GmailConversation>();
  private loading = new Set<string>();
  private generation = 0;

  setList(key: string, page: InboxPageData) { remember(this.lists, key, page, 30); }
  setConversation(id: string, conversation: GmailConversation) { remember(this.conversations, id, conversation, 60); }
  clear() { this.generation++; this.lists.clear(); this.conversations.clear(); }

  /** Changes shown immediately, in every list that contains the conversation. */
  patch(ids: string[], patch: Partial<Pick<InboxPageData["messages"][number], "read" | "starred" | "status" | "category" | "suggest">>) {
    for (const [key, page] of this.lists) this.lists.set(key, patchPage(page, ids, patch));
    const { starred, status, category } = patch;
    for (const id of ids) {
      const conversation = this.conversations.get(id);
      if (conversation) this.conversations.set(id, { ...conversation, ...(starred !== undefined ? { starred } : {}), ...(status ? { status } : {}), ...(category !== undefined ? { category } : {}) });
    }
  }

  /** Loads the stored copy ahead of a click. Does not contact Gmail or mark anything as read. */
  async warm(id: string) {
    if (this.conversations.has(id) || this.loading.has(id)) return;
    const generation = this.generation;
    this.loading.add(id);
    try {
      const saved = await mailRequest({ op: "saved", id });
      if (saved && generation === this.generation && !this.conversations.has(id)) this.setConversation(id, saved);
    } catch { /* Opening the email reports any problem. */ }
    finally { this.loading.delete(id); }
  }
}

export function patchPage(page: InboxPageData, ids: string[], patch: Partial<InboxPageData["messages"][number]>): InboxPageData {
  return page.messages.some(message => ids.includes(message.id)) ? { ...page, messages: page.messages.map(message => ids.includes(message.id) ? { ...message, ...patch } : message) } : page;
}

function remember<T>(map: Map<string, T>, key: string, value: T, limit: number) {
  map.delete(key);
  map.set(key, value);
  if (map.size > limit) map.delete(map.keys().next().value!);
}
