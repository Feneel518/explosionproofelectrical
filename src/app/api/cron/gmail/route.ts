import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma/db";
import { syncGmail } from "@/lib/gmail/sync";
import { prepareRecentDrafts } from "@/lib/gmail/prepareDraft";
import { isDashboardEmailAllowed } from "@/lib/check/dashboardAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret || ""}`);
  if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return new Response("Unauthorized", { status: 401 });
  const started = Date.now();
  const connections = await prisma.gmailConnection.findMany({ select: { userId: true, user: { select: { email: true } } } });
  let synced = 0; let failed = 0; let prepared = 0;
  for (const connection of connections) {
    if (!isDashboardEmailAllowed(connection.user.email)) continue;
    try { await syncGmail(connection.userId); synced++; } catch { failed++; }
  }
  // Mail checks come first. A draft that cannot be prepared is retried later and never fails the mail check.
  for (const connection of connections) {
    if (!isDashboardEmailAllowed(connection.user.email)) continue;
    try { prepared += await prepareRecentDrafts(connection.userId, { limit: 4, startBefore: started + 110_000 }); } catch (error) { console.error("Draft preparation failed", error instanceof Error ? error.name : "unknown"); }
  }
  return Response.json({ synced, failed, prepared }, { status: failed ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
