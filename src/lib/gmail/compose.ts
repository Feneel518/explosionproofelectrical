import nodemailer from "nodemailer";
import { z } from "zod";
import { gmailGet } from "./google";
import { flattenParts, header, type GmailMessage } from "./mime";
import { quotationMessageHtml } from "../quotations/emailMessage";

/** Vercel rejects request bodies above 4.5 MB, so uploaded files stay below it. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Forwarded originals are fetched server-side; Gmail accepts up to 25 MB of attachments. */
export const MAX_FORWARD_BYTES = 18 * 1024 * 1024;
export const COMPOSE_MODES = ["NEW", "REPLY", "REPLY_ALL", "FORWARD"] as const;
export type ComposeMode = (typeof COMPOSE_MODES)[number];

const noControl = (value: string) => !/[\r\n\x00-\x1f]/.test(value);
const addresses = z.array(z.email().max(254)).max(50);

export const composeSchema = z.object({
  mode: z.enum(COMPOSE_MODES),
  /** The mailbox a new email is sent from. Replies and forwards always use the original email's mailbox. */
  mailboxId: z.string().uuid().optional(),
  notificationId: z.string().uuid().optional(),
  messageId: z.string().regex(/^[a-zA-Z0-9_-]{1,200}$/).optional(),
  to: addresses, cc: addresses.default([]), bcc: addresses.default([]),
  subject: z.string().trim().max(998).refine(noControl, "Invalid subject."),
  body: z.string().max(100_000),
  quote: z.object({ attribution: z.string().max(5_000), text: z.string().max(200_000) }).nullable().default(null),
  forwardAttachments: z.boolean().default(false),
}).refine(value => value.to.length + value.cc.length + value.bcc.length > 0, "Add at least one recipient.")
  .refine(value => value.mode === "NEW" || (!!value.notificationId && !!value.messageId), "Select the original email again.");
export type ComposeInput = z.infer<typeof composeSchema>;

export { headerAddresses, replyDefaults } from "./replyDefaults";

export type ThreadHeaders = { threadId: string; messageId: string; references: string[]; subject: string; from: string; replyTo: string; to: string; cc: string };

export async function getThreadHeaders(accessToken: string, gmailMessageId: string, expectedThreadId: string): Promise<ThreadHeaders> {
  const names = ["Message-ID", "References", "Subject", "From", "Reply-To", "To", "Cc"].map(name => `metadataHeaders=${encodeURIComponent(name)}`).join("&");
  const message = await gmailGet<GmailMessage>(accessToken, `messages/${encodeURIComponent(gmailMessageId)}?format=metadata&${names}`);
  if (message.threadId !== expectedThreadId) throw new Error("This email does not belong to the conversation.");
  const messageId = header(message.payload, "message-id").trim();
  const ids = header(message.payload, "references").match(/<[^<>\s\x00-\x1f]+@[^<>\s\x00-\x1f]+>/g) || [];
  const valid = /^<[^<>\s\x00-\x1f]+@[^<>\s\x00-\x1f]+>$/.test(messageId);
  return {
    threadId: message.threadId, messageId: valid ? messageId : "",
    references: [...new Set([...ids.slice(-20), ...(valid ? [messageId] : [])])],
    subject: header(message.payload, "subject").replace(/[\r\n\x00-\x1f]/g, " ").slice(0, 990),
    from: header(message.payload, "from"), replyTo: header(message.payload, "reply-to"),
    to: header(message.payload, "to"), cc: header(message.payload, "cc"),
  };
}

const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const lines = (value: string) => escape(value).replaceAll("\n", "<br>");

export function composeBodies(input: Pick<ComposeInput, "mode" | "body" | "quote">) {
  const body = input.body.trimEnd();
  if (!input.quote) return { text: body, html: quotationMessageHtml(body || " ") };
  const { attribution, text } = input.quote;
  if (input.mode === "FORWARD") {
    return {
      text: `${body}\n\n${attribution}\n\n${text}`.trimStart(),
      html: `${body ? quotationMessageHtml(body) : ""}<br><div class="gmail_quote">${lines(attribution)}<br><br>${lines(text)}</div>`,
    };
  }
  return {
    text: `${body}\n\n${attribution}\n${text.split("\n").map(line => `> ${line}`).join("\n")}`,
    html: `${quotationMessageHtml(body || " ")}<br><div class="gmail_quote"><div>${lines(attribution)}</div><blockquote class="gmail_quote" style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">${lines(text)}</blockquote></div>`,
  };
}

export type ComposeFile = { filename: string; content: Buffer; contentType: string };

export async function forwardedAttachments(accessToken: string, gmailMessageId: string, expectedThreadId: string): Promise<ComposeFile[]> {
  const message = await gmailGet<GmailMessage>(accessToken, `messages/${encodeURIComponent(gmailMessageId)}?format=full`);
  if (message.threadId !== expectedThreadId) throw new Error("This email does not belong to the conversation.");
  const parts = flattenParts(message.payload).filter(part => !!part.filename && (!!part.body?.attachmentId || !!part.body?.data));
  if (parts.reduce((total, part) => total + (part.body?.size || 0), 0) > MAX_FORWARD_BYTES) throw new ComposeError("The original files are larger than 18 MB. Forward without them or use Gmail.");
  const files: ComposeFile[] = [];
  for (const part of parts) {
    const body = part.body!.attachmentId
      ? await gmailGet<{ data: string }>(accessToken, `messages/${encodeURIComponent(message.id)}/attachments/${encodeURIComponent(part.body!.attachmentId)}`)
      : part.body!;
    files.push({ filename: safeFilename(part.filename || "Attachment"), content: Buffer.from(body.data || "", "base64url"), contentType: part.mimeType || "application/octet-stream" });
  }
  return files;
}

export class ComposeError extends Error {}

export const safeFilename = (name: string) => name.replace(/[\r\n"\\/\x00-\x1f]/g, "_").slice(0, 180) || "Attachment";

export async function buildComposeMime(input: { sender: string; to: string[]; cc: string[]; bcc: string[]; subject: string; text: string; html: string; reply?: ThreadHeaders; files: ComposeFile[] }) {
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
  const result = await transport.sendMail({
    from: input.sender, to: input.to, cc: input.cc, bcc: input.bcc, subject: input.subject || "(No subject)",
    text: input.text, html: input.html,
    ...(input.reply?.messageId ? { inReplyTo: input.reply.messageId, references: input.reply.references } : {}),
    attachments: input.files.map(file => ({ filename: file.filename, content: file.content, contentType: file.contentType })),
    disableFileAccess: true, disableUrlAccess: true,
  });
  return (result.message as Buffer).toString("base64url");
}
