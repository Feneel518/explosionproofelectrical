import { requireAuth } from "@/lib/check/requireAuth";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { prisma } from "@/lib/prisma/db";
import { gmailAccess } from "@/lib/gmail/access";
import { isSameOrigin } from "@/lib/security/sameOrigin";
import { gmailCanSend, GmailApiError } from "@/lib/gmail/google";
import { GmailSendUncertainError, sendQuotationWithGmailReceipt } from "@/lib/gmail/send";
import {
  buildComposeMime, ComposeError, composeBodies, composeSchema, forwardedAttachments, getThreadHeaders,
  MAX_UPLOAD_BYTES, safeFilename, type ComposeFile, type ThreadHeaders,
} from "@/lib/gmail/compose";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const reply = (message: string, status: number, extra: Record<string, unknown> = {}) =>
  Response.json({ ok: false, message, ...extra }, { status, headers: { "Cache-Control": "no-store" } });

/** Sends a new email, reply or forward from the connected mailbox. Never retried automatically. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return reply("Invalid request origin.", 403);
  const { user } = await requireAuth();
  if (!hasPermission(user, "sales.write")) return reply("You do not have permission to send email.", 403);

  let form: FormData;
  try { form = await request.formData(); } catch { return reply("The message is too large. Attach files up to 4 MB in total.", 413); }
  let payload: unknown;
  try { payload = JSON.parse(String(form.get("payload") || "")); } catch { return reply("Invalid message.", 400); }
  const parsed = composeSchema.safeParse(payload);
  if (!parsed.success) return reply(parsed.error.issues[0]?.message || "Enter valid recipients, then try again.", 400);
  const input = parsed.data;

  const uploads = form.getAll("files").filter((value): value is File => value instanceof File);
  if (uploads.length > 10) return reply("Attach up to 10 files.", 400);
  if (uploads.reduce((total, file) => total + file.size, 0) > MAX_UPLOAD_BYTES) return reply("Attach files up to 4 MB in total, or share larger files from Gmail.", 413);

  // A reply or forward leaves from the mailbox that received the email; a new email from the chosen one.
  const notification = input.mode === "NEW" ? null : await prisma.gmailNotification.findFirst({ where: { id: input.notificationId, userId: user.id }, select: { threadId: true, connectionId: true } });
  if (input.mode !== "NEW" && !notification) return reply("The original conversation is no longer available.", 404);
  const mailboxId = notification?.connectionId ?? input.mailboxId;
  const connections = await prisma.gmailConnection.findMany({ where: { userId: user.id, ...(mailboxId ? { id: mailboxId } : {}) }, select: { id: true, email: true, grantedScopes: true, connectedAt: true }, take: 2 });
  if (connections.length > 1) return reply("Choose which mailbox to send from.", 400);
  const connection = connections[0];
  if (!connection) return reply(mailboxId ? "This mailbox is no longer connected. Reload the inbox." : "Connect Gmail before sending email.", 409);
  if (!gmailCanSend(connection.grantedScopes)) return reply(`Reconnect ${connection.email} from mailbox settings and allow sending.`, 409);

  let raw: string;
  let headers: ThreadHeaders | undefined;
  let accessToken: string;
  try {
    accessToken = (await gmailAccess(user.id, connection.id)).accessToken;
    if (notification) headers = await getThreadHeaders(accessToken, input.messageId!, notification.threadId);
    const files: ComposeFile[] = await Promise.all(uploads.map(async file => ({
      filename: safeFilename(file.name), content: Buffer.from(await file.arrayBuffer()), contentType: file.type || "application/octet-stream",
    })));
    if (input.mode === "FORWARD" && input.forwardAttachments && headers) files.unshift(...await forwardedAttachments(accessToken, input.messageId!, headers.threadId));
    const { text, html } = composeBodies(input);
    raw = await buildComposeMime({ sender: connection.email, to: input.to, cc: input.cc, bcc: input.bcc, subject: input.subject, text, html, reply: input.mode === "FORWARD" ? undefined : headers, files });
    // A disconnect or reconnect while preparing invalidates the send.
    if (!await prisma.gmailConnection.count({ where: { id: connection.id, connectedAt: connection.connectedAt } })) return reply("Your Gmail connection changed. Reload the inbox.", 409);
  } catch (error) {
    if (error instanceof ComposeError || error instanceof GmailApiError) return reply(error.message, 400);
    return reply("Could not prepare this email. Check the original conversation and try again.", 400);
  }

  try {
    const receipt = await sendQuotationWithGmailReceipt(accessToken, raw, headers?.threadId);
    if (input.notificationId) await prisma.gmailNotification.updateMany({ where: { id: input.notificationId, userId: user.id, readAt: null }, data: { readAt: new Date() } });
    return Response.json({ ok: true, id: receipt.id, threadId: receipt.threadId || headers?.threadId || null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof GmailSendUncertainError) return reply(error.message, 502, { uncertain: true });
    if (error instanceof GmailApiError) return reply(error.message, 502);
    return reply("Gmail did not confirm the send. Check your Gmail Sent folder before sending again.", 502, { uncertain: true });
  }
}
