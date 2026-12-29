import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getGmailConversationAction, getSavedGmailConversationAction, listGmailMessagesAction, type InboxFilters } from "@/lib/actions/dashboard/gmail/messageActions";
import { getGmailInboxAction } from "@/lib/actions/dashboard/gmail/inboxActions";
import { getGmailDraftSuggestionAction, prepareGmailDraftAction } from "@/lib/actions/dashboard/gmail/draftActions";
import { isSameOrigin } from "@/lib/security/sameOrigin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const requests = z.discriminatedUnion("op", [
  z.object({ op: z.literal("list"), filters: z.record(z.string(), z.unknown()) }),
  z.object({ op: z.literal("saved"), id: z.string().uuid() }),
  z.object({ op: z.literal("open"), id: z.string().uuid(), before: z.string().max(200).optional(), refresh: z.boolean().optional() }),
  z.object({ op: z.literal("suggestion"), id: z.string().uuid() }),
  z.object({ op: z.literal("prepare"), id: z.string().uuid(), kind: z.enum(["QUOTATION", "ORDER"]) }),
  z.object({ op: z.literal("inbox"), sync: z.boolean().optional(), rescan: z.boolean().optional() }),
]);

/**
 * Mail reads, and reading an email's items, which can take a minute. The browser runs server actions one at a time, so a mail check used to hold up the list and
 * every opened email. Requests here run in parallel. Each function authenticates and scopes to its user.
 */
export async function POST(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!isSameOrigin(request)) return Response.json({ error: "Invalid request origin." }, { status: 403, headers });
  const parsed = requests.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request." }, { status: 400, headers });
  const input = parsed.data;
  try {
    const result = input.op === "list" ? await listGmailMessagesAction(input.filters as InboxFilters)
      : input.op === "saved" ? await getSavedGmailConversationAction(input.id)
      : input.op === "open" ? await getGmailConversationAction(input.id, input.before, input.refresh)
      : input.op === "suggestion" ? await getGmailDraftSuggestionAction(input.id)
      : input.op === "prepare" ? await prepareGmailDraftAction(input.id, input.kind)
      : await getGmailInboxAction({ sync: input.sync, rescan: input.rescan });
    return Response.json(result, { headers });
  } catch (error) {
    unstable_rethrow(error);
    console.error("Mail request failed", input.op, error instanceof Error ? error.name : "unknown");
    return Response.json({ error: "Could not load mail." }, { status: 500, headers });
  }
}
