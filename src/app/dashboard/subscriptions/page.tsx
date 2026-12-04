import Link from "next/link";
import { AddMarketingSubscriber, MarketingEmailComposer, RefreshMarketingCampaigns } from "@/components/dashboard/marketing/MarketingEmailForms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { hasPermission } from "@/lib/check/permissionPolicy";
import { requirePagePermission } from "@/lib/check/permissions";
import { DASHBOARD_SUBSCRIBER_SOURCE, marketingAudience, WEBSITE_SUBSCRIBER_SOURCE } from "@/lib/marketing/subscriberAudience";
import { prisma } from "@/lib/prisma/db";

const pageSize = 25;
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export default async function SubscriptionsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { user } = await requirePagePermission("sales.read");
  const canWrite = hasPermission(user, "sales.write");
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 200) : "";
  const search = { contains: query, mode: "insensitive" as const };
  const where = query ? { OR: [{ email: search }, { name: search }] } : {};
  const [recipientCount, subscriberCount, campaigns] = await Promise.all([
    prisma.newsletterSubscriber.count({ where: marketingAudience }),
    prisma.newsletterSubscriber.count({ where }),
    prisma.marketingCampaign.findMany({ select: { id: true, subject: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const pageCount = Math.max(1, Math.ceil(subscriberCount / pageSize));
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) ? Math.min(Math.max(1, requestedPage), pageCount) : 1;
  const [subscribers, deliveries] = await Promise.all([
    prisma.newsletterSubscriber.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.emailOutbox.groupBy({ by: ["campaignId", "status"], where: { campaignId: { in: campaigns.map(campaign => campaign.id) } }, _count: { _all: true } }),
  ]);

  const paginationUrl = (nextPage: number) => `?${new URLSearchParams({ ...(query ? { q: query } : {}), page: String(nextPage) })}`;
  return <div className="space-y-6">
    <header className="space-y-1">
      <h1 className="text-2xl font-semibold">Subscriptions & marketing</h1>
      <p className="text-sm text-muted-foreground">Manage subscriber email addresses and send updates to people who have opted in.</p>
    </header>
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <section aria-labelledby="subscriber-list" className="min-w-0 rounded-lg border">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
          <h2 id="subscriber-list" className="font-semibold">Subscribers</h2>
          <span className="text-sm text-muted-foreground">{recipientCount.toLocaleString("en-IN")} opted in</span>
        </div>
        {canWrite && <AddMarketingSubscriber />}
        <form action="/dashboard/subscriptions" className="flex gap-2 border-b p-4">
          <Input name="q" type="search" defaultValue={query} placeholder="Search name or email" aria-label="Search subscribers" maxLength={200} className="min-w-0" />
          <Button variant="outline" type="submit">Search</Button>
          {query && <Button variant="ghost" asChild><Link href="/dashboard/subscriptions">Clear</Link></Button>}
        </form>
        {!subscribers.length ? <p className="p-4 text-sm text-muted-foreground">{query ? "No subscribers match your search." : "Website sign-ups and email addresses you add will appear here."}</p>
          : <ul className="divide-y">{subscribers.map(subscriber => {
            const eligible = subscriber.status === "SUBSCRIBED" && (subscriber.source === WEBSITE_SUBSCRIBER_SOURCE || subscriber.source === DASHBOARD_SUBSCRIBER_SOURCE);
            const status = subscriber.status === "UNSUBSCRIBED" ? "Unsubscribed" : eligible ? "Subscribed" : "Opt-in needed";
            return <li key={subscriber.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-4 py-3">
              <div className="min-w-0">
                <p className="break-all font-medium">{subscriber.email}</p>
                {subscriber.name && <p className="break-words text-sm text-muted-foreground">{subscriber.name}</p>}
                {subscriber.lastSentAt && <p className="mt-1 text-xs text-muted-foreground">Last emailed {dateFormat.format(subscriber.lastSentAt)} IST</p>}
              </div>
              <Badge variant={eligible ? "secondary" : "outline"}>{status}</Badge>
            </li>;
          })}</ul>}
        {pageCount > 1 && <nav aria-label="Subscriber pages" className="flex flex-wrap items-center justify-between gap-2 border-t p-4 text-sm">
          <span>Page {page} of {pageCount}</span>
          <div className="flex gap-2">
            {page > 1 && <Button variant="outline" size="sm" asChild><Link href={paginationUrl(page - 1)}>Previous</Link></Button>}
            {page < pageCount && <Button variant="outline" size="sm" asChild><Link href={paginationUrl(page + 1)}>Next</Link></Button>}
          </div>
        </nav>}
      </section>
      <div className="min-w-0 space-y-6">
        {canWrite && <MarketingEmailComposer recipientCount={recipientCount} />}
        <section aria-labelledby="campaign-history" className="rounded-lg border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
            <h2 id="campaign-history" className="font-semibold">Recent campaigns</h2>
            {campaigns.length > 0 && <RefreshMarketingCampaigns />}
          </div>
          {campaigns.length ? <ul className="divide-y">{campaigns.map(campaign => {
            const counts = new Map(deliveries.filter(row => row.campaignId === campaign.id).map(row => [row.status, row._count._all]));
            const waiting = (counts.get("PENDING") ?? 0) + (counts.get("PROCESSING") ?? 0);
            return <li key={campaign.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2"><p className="min-w-0 break-words font-medium">{campaign.subject}</p><time dateTime={campaign.createdAt.toISOString()} className="text-xs text-muted-foreground">{dateFormat.format(campaign.createdAt)} IST</time></div>
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">{counts.get("SENT") ?? 0} sent</Badge>
                {waiting > 0 && <Badge variant="outline">{waiting} queued</Badge>}
                {!!counts.get("SKIPPED") && <Badge variant="outline">{counts.get("SKIPPED")} skipped</Badge>}
                {!!counts.get("FAILED") && <Badge variant="destructive">{counts.get("FAILED")} failed</Badge>}
              </div>
            </li>;
          })}</ul> : <p className="p-4 text-sm text-muted-foreground">Campaign delivery progress will appear here after you send an email.</p>}
        </section>
      </div>
    </div>
  </div>;
}
