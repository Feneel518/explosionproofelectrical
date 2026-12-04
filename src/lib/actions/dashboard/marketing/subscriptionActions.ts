"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/check/permissions";
import { dispatchEmailOutbox } from "@/lib/email/outbox";
import { escapeEmailHtml, renderThemedEmailLayout } from "@/lib/email/themeTemplate";
import { DASHBOARD_SUBSCRIBER_SOURCE, marketingAudience } from "@/lib/marketing/subscriberAudience";
import { unsubscribeUrl } from "@/lib/marketing/unsubscribe";
import { prisma } from "@/lib/prisma/db";

const page = "/dashboard/subscriptions";
const subscriberSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  name: z.string().trim().max(160).optional(),
  consent: z.literal(true),
});

export async function addMarketingSubscriberAction(input: { email: string; name?: string; consent: boolean }) {
  await requirePermission("sales.write");
  const parsed = subscriberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter a valid email address and confirm the subscriber opted in." };
  const { email, name } = parsed.data;
  await prisma.newsletterSubscriber.upsert({
    where: { email },
    create: { email, name: name || null, source: DASHBOARD_SUBSCRIBER_SOURCE },
    update: { name: name || undefined, source: DASHBOARD_SUBSCRIBER_SOURCE, status: "SUBSCRIBED", unsubscribedAt: null },
  });
  revalidatePath(page);
  return { ok: true, message: "Subscriber saved." };
}

const campaignSchema = z.object({
  id: z.uuid(),
  subject: z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/),
  message: z.string().trim().min(1).max(12_000),
  expectedRecipients: z.number().int().positive(),
});

export async function queueMarketingCampaignAction(input: z.infer<typeof campaignSchema>) {
  const { user } = await requirePermission("sales.write");
  const parsed = campaignSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter a subject and message and review the number of recipients." };
  const { id, subject, message, expectedRecipients } = parsed.data;
  const body = escapeEmailHtml(message).replace(/\r?\n/g, "<br>");

  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`marketing-campaign:${id}`}))`;
    const existing = await tx.marketingCampaign.findUnique({ where: { id }, select: { createdById: true } });
    if (existing) return existing.createdById === user.id
      ? { ok: true, message: "Campaign already queued." }
      : { ok: false, message: "This campaign could not be queued. Reload and try again." };

    const subscribers = await tx.newsletterSubscriber.findMany({ where: marketingAudience, select: { id: true, email: true } });
    if (subscribers.length !== expectedRecipients) return { ok: false, message: "The subscriber count changed. Review the new count and send again." };
    await tx.marketingCampaign.create({ data: { id, subject, createdById: user.id } });
    await tx.emailOutbox.createMany({ data: subscribers.map(subscriber => ({
      campaignId: id,
      deduplicationKey: `marketing:${id}:${subscriber.id}`,
      recipient: subscriber.email,
      subject,
      html: renderThemedEmailLayout({
        title: subject,
        bodyHtml: `<p style="line-height:1.6;margin:0 0 24px">${body}</p><p style="font-size:12px"><a href="${escapeEmailHtml(unsubscribeUrl(subscriber.id))}">Unsubscribe from ExEC marketing emails</a></p>`,
      }),
    })) });
    return { ok: true, message: `Campaign queued for ${subscribers.length} ${subscribers.length === 1 ? "subscriber" : "subscribers"}.` };
  });

  if (result.ok) after(() => dispatchEmailOutbox({ campaignId: id }).then(() => undefined));
  revalidatePath(page);
  return result;
}
