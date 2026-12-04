import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { absoluteUrl } from "@/lib/seo/site";

function signature(id: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Missing subscription signing secret.");
  return createHmac("sha256", secret).update(`newsletter-unsubscribe:${id}`).digest();
}

export function unsubscribeUrl(id: string) {
  const token = `${id}.${signature(id).toString("base64url")}`;
  return absoluteUrl(`/subscriptions/unsubscribe?token=${token}`);
}

export function unsubscribeSubscriberId(token: string) {
  const [id, value, extra] = token.split(".", 3);
  if (extra !== undefined || !z.uuid().safeParse(id).success || !/^[A-Za-z0-9_-]{43}$/.test(value ?? "")) return null;
  return timingSafeEqual(Buffer.from(value, "base64url"), signature(id)) ? id : null;
}
