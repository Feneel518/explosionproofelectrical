import { prisma } from "@/lib/prisma/db";
import { decryptGmailSecret } from "./crypto";
import { cachedGmailToken, gmailGet } from "./google";
import { type GmailMessage } from "./mime";

export async function gmailAccess(userId: string, connectionId: string) {
  const connection = await prisma.gmailConnection.findFirst({ where: { id: connectionId, userId } });
  if (!connection) throw new Error("Connect Gmail before opening messages.");
  const accessToken = await cachedGmailToken(connection.encryptedRefreshToken, decryptGmailSecret);
  return { accessToken, connectionId: connection.id, email: connection.email, connectedAt: connection.connectedAt };
}

export async function ownedGmailMessage(userId: string, notificationId: string, messageId?: string) {
  const notification = await prisma.gmailNotification.findFirst({ where: { id: notificationId, userId } });
  if (!notification) throw new Error("Email not found.");
  const access = await gmailAccess(userId, notification.connectionId);
  const message = await gmailGet<GmailMessage>(access.accessToken, `messages/${encodeURIComponent(messageId || notification.messageId)}?format=full`);
  if (message.threadId !== notification.threadId) throw new Error("Attachment does not belong to this conversation.");
  if (!await prisma.gmailConnection.count({ where: { id: access.connectionId, connectedAt: access.connectedAt } })) throw new Error("Mailbox changed. Reload the inbox.");
  return { notification, message, ...access };
}
