import type { Prisma } from "@prisma/client";

export const WEBSITE_SUBSCRIBER_SOURCE = "FOOTER_FORM";
export const DASHBOARD_SUBSCRIBER_SOURCE = "DASHBOARD_OPT_IN";

export const marketingAudience = {
  status: "SUBSCRIBED",
  source: { in: [WEBSITE_SUBSCRIBER_SOURCE, DASHBOARD_SUBSCRIBER_SOURCE] },
} satisfies Prisma.NewsletterSubscriberWhereInput;
