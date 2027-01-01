import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";

import { prisma } from "@/lib/prisma/db";
import type { Section } from "./rules";

/**
 * Workers open their own link once and the phone remembers them. They have no password and no dashboard session, so nothing
 * outside /work can be reached this way. The link holds a code made from the worker and a key that changes when a new link is given.
 */
export const WORKER_COOKIE = "shop_worker";
const LINK = "shop-link";
const ROLE = /^SHOP_(OFF_)?(MACHINING|DRILLING|PAINTING|ASSEMBLY)$/;

export const roleFor = (section: Section, active: boolean) => `SHOP_${active ? "" : "OFF_"}${section}`;
function readRole(role: string) {
  const match = ROLE.exec(role);
  return match && { section: match[2] as Section, active: !match[1] };
}

function sign(userId: string, key: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set.");
  return createHmac("sha256", secret).update(`shop-worker:${userId}:${key}`).digest("base64url");
}
const tokenFor = (userId: string, key: string) => `${userId}.${sign(userId, key)}`;

const select = { id: true, name: true, role: true, accounts: { where: { providerId: LINK }, take: 1, select: { accountId: true } } } as const;

export type ShopWorker = { id: string; name: string; section: Section };

/** The worker a link belongs to. Null once the worker is stopped or has a newer link. */
export async function findWorker(token: string | undefined): Promise<ShopWorker | null> {
  const [id, code] = token?.split(".") ?? [];
  if (!id || !code) return null;
  const user = await prisma.user.findUnique({ where: { id }, select });
  const role = user && readRole(user.role), key = user?.accounts[0]?.accountId;
  if (!user || !role?.active || !key) return null;
  const given = Buffer.from(code), right = Buffer.from(sign(id, key));
  return given.length === right.length && timingSafeEqual(given, right) ? { id, name: user.name ?? "", section: role.section } : null;
}

/** Whoever is using this phone, read fresh each time so a stopped worker is out at once. */
export const getWorker = cache(async () => findWorker((await cookies()).get(WORKER_COOKIE)?.value));

export type WorkerRow = { id: string; name: string; section: Section; active: boolean; link: string };

/** Everyone with a link, for the office. */
export async function listWorkers(): Promise<WorkerRow[]> {
  const users = await prisma.user.findMany({ where: { role: { startsWith: "SHOP_" } }, orderBy: { name: "asc" }, select });
  return users.flatMap((user) => {
    const role = readRole(user.role), key = user.accounts[0]?.accountId;
    return role && key ? [{ id: user.id, name: user.name ?? "", ...role, link: `/work/in/${tokenFor(user.id, key)}` }] : [];
  }).sort((a, b) => Number(b.active) - Number(a.active));
}

export const isWorkerRole = (role: string) => ROLE.test(role);
export const WORKER_LINK = LINK;
