import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { unsubscribeSubscriberId } from "@/lib/marketing/unsubscribe";
import { prisma } from "@/lib/prisma/db";

export const metadata: Metadata = {
  title: "Unsubscribe from ExEC marketing emails",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function unsubscribe(token: string) {
  "use server";
  const id = unsubscribeSubscriberId(token);
  if (!id) redirect("/subscriptions/unsubscribe");
  await prisma.newsletterSubscriber.updateMany({ where: { id, status: "SUBSCRIBED" }, data: { status: "UNSUBSCRIBED", unsubscribedAt: new Date() } });
  revalidatePath("/dashboard/subscriptions");
  redirect("/subscriptions/unsubscribe?done=1");
}

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ token?: string; done?: string }> }) {
  const { token, done } = await searchParams;
  const valid = typeof token === "string" && Boolean(unsubscribeSubscriberId(token));
  return <main className="mx-auto max-w-lg space-y-5 px-6 py-20">
    <h1 className="text-2xl font-semibold">ExEC marketing emails</h1>
    {done === "1" ? <p role="status">You’ve unsubscribed from ExEC marketing emails.</p>
      : valid ? <form action={unsubscribe.bind(null, token!)} className="space-y-4">
        <p>Confirm that you want to stop receiving marketing emails from ExEC.</p>
        <Button type="submit">Unsubscribe</Button>
      </form>
      : <p>This unsubscribe link is invalid. Open the link from a recent ExEC marketing email.</p>}
  </main>;
}
