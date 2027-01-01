import { NextResponse, type NextRequest } from "next/server";

import { findWorker, WORKER_COOKIE } from "@/lib/shopfloor/workerAccess";

/** The link from WhatsApp. It signs this phone in and goes to the work list. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const worker = await findWorker(token);
  const response = NextResponse.redirect(new URL(worker ? "/work" : "/work?link=old", request.url), 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  if (worker) response.cookies.set(WORKER_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/work", maxAge: 400 * 24 * 60 * 60 });
  return response;
}
