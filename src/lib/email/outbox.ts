import "server-only";
import { marketingAudience } from "@/lib/marketing/subscriberAudience";
import { prisma } from "@/lib/prisma/db";
import transporter from "./nodemailer";

export async function dispatchEmailOutbox(target?: string | { campaignId?: string }) {
  const marketing = typeof target === "object";
  const scope = marketing
    ? { campaignId: target.campaignId ?? { not: null } }
    : { campaignId: null, ...(target ? { id: target } : {}) };
  const now = new Date();
  await prisma.emailOutbox.updateMany({ where: { ...scope, status: "PROCESSING", attempts: { gte: 5 }, lockedUntil: { lt: now } }, data: { status: "FAILED", lockedUntil: null, lastError: "Delivery did not complete. Check the mail service." } });
  const candidates = await prisma.emailOutbox.findMany({
    where: { ...scope, attempts: { lt: 5 }, nextAttemptAt: { lte: now }, OR: [{ status: "PENDING" }, { status: "PROCESSING", lockedUntil: { lt: now } }] },
    orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }], take: marketing ? 5 : 1,
  });
  const deliveries = await Promise.all(candidates.map(async mail => {
    const lease = new Date(Date.now() + 120_000);
    const claim = await prisma.emailOutbox.updateMany({ where: { id: mail.id, attempts: mail.attempts,
      OR: [{ status: "PENDING" }, { status: "PROCESSING", lockedUntil: { lt: now } }] },
      data: { status: "PROCESSING", lockedUntil: lease, attempts: { increment: 1 } } });
    if (claim.count !== 1) return 0;
    const claimed = { id: mail.id, status: "PROCESSING", lockedUntil: lease };
    try {
      if (marketing && !await prisma.newsletterSubscriber.count({ where: { ...marketingAudience, email: mail.recipient } })) {
        await prisma.emailOutbox.updateMany({ where: claimed, data: { status: "SKIPPED", lockedUntil: null, lastError: null } });
        return 0;
      }
      await transporter.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER || process.env.EMAIL_USER, to: mail.recipient, replyTo: mail.replyTo || undefined, subject: mail.subject, html: mail.html });
    } catch {
      await prisma.emailOutbox.updateMany({ where: claimed, data: {
        status: mail.attempts + 1 >= 5 ? "FAILED" : "PENDING", lockedUntil: null,
        nextAttemptAt: new Date(Date.now() + 60_000 * 2 ** mail.attempts), lastError: "Email delivery failed. Check the mail service before retrying.",
      } });
      return 0;
    }
    const sentAt = new Date();
    await prisma.$transaction(async tx => {
      const updated = await tx.emailOutbox.updateMany({ where: claimed, data: { status: "SENT", sentAt, lockedUntil: null, lastError: null } });
      if (marketing && updated.count) {
        await tx.newsletterSubscriber.updateMany({
          where: { email: mail.recipient, OR: [{ lastSentAt: null }, { lastSentAt: { lt: sentAt } }] },
          data: { lastSentAt: sentAt },
        });
      }
    });
    return 1;
  }));
  return { sent: deliveries.filter(Boolean).length };
}
