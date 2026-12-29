import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma/db";
import { requireAuth } from "@/lib/check/requireAuth";
import { createGmailOAuthState } from "@/lib/gmail/crypto";
import { gmailConfiguration, GMAIL_SCOPE, GMAIL_STATE_COOKIE } from "@/lib/gmail/google";

export const runtime = "nodejs";

/** Adds a mailbox. With ?mailbox=, Google suggests that mailbox again so its access can be renewed. */
export async function GET(request: NextRequest) {
  const { user } = await requireAuth();
  try {
    const config = gmailConfiguration();
    const mailboxId = z.string().uuid().safeParse(request.nextUrl.searchParams.get("mailbox"));
    const mailbox = mailboxId.success ? await prisma.gmailConnection.findFirst({ where: { id: mailboxId.data, userId: user.id }, select: { email: true } }) : null;
    const { state, challenge, cookie } = createGmailOAuthState(user.id);
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code",
      scope: GMAIL_SCOPE, access_type: "offline", prompt: "consent select_account",
      state, code_challenge: challenge, code_challenge_method: "S256",
      ...(mailbox ? { login_hint: mailbox.email } : {}),
    }).toString();
    const response = NextResponse.redirect(url);
    response.headers.set("Cache-Control", "no-store");
    response.cookies.set(GMAIL_STATE_COOKIE, cookie, {
      httpOnly: true, secure: config.origin.startsWith("https:"), sameSite: "lax",
      path: "/api/gmail", maxAge: 600,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Gmail setup is incomplete. See docs/gmail-dashboard.md." }, { status: 503 });
  }
}
