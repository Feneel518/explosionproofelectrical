"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/check/permissions";
import { prisma } from "@/lib/prisma/db";
import { text, type ShopResult } from "@/lib/shopfloor/ledger";
import type { Section } from "@/lib/shopfloor/rules";
import { isWorkerRole, roleFor, WORKER_LINK } from "@/lib/shopfloor/workerAccess";

async function change(work: () => Promise<string>): Promise<ShopResult> {
  await requirePermission("production.write");
  try {
    const message = await work();
    revalidatePath("/dashboard/manufacturing/workers");
    return { ok: true, message };
  } catch (error) {
    console.error("Worker change failed", error);
    const readable = error instanceof Error && !("code" in error) && !error.name.startsWith("Prisma");
    return { ok: false, message: readable ? error.message : "This could not be saved. Reload the page and try again." };
  }
}

async function existing(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true, name: true } });
  // Only workers made here: this must never change the role of someone who uses the dashboard.
  if (!user || !isWorkerRole(user.role)) throw new Error("Worker not found.");
  return user;
}

export async function saveWorkerAction(input: { id?: string; name: string; section: Section; active: boolean }): Promise<ShopResult> {
  return change(async () => {
    const name = text(input.name, 60), role = roleFor(input.section, Boolean(input.active));
    if (!name) throw new Error("Enter the name.");
    if (!isWorkerRole(role)) throw new Error("Choose the section.");
    if (input.id) {
      const user = await existing(input.id);
      await prisma.user.update({ where: { id: user.id }, data: { name, role } });
      return `${name} saved.`;
    }
    const id = randomUUID();
    // No real address and no password: the link is the only way in.
    await prisma.user.create({ data: { id, name, role, email: `${id}@worker.invalid`, emailVerified: false, accounts: { create: { providerId: WORKER_LINK, accountId: randomUUID() } } } });
    return `${name} added. Now send the link.`;
  });
}

/** For a lost phone: the old link and every phone signed in with it stop working. */
export async function newWorkerLinkAction(id: string): Promise<ShopResult> {
  return change(async () => {
    const user = await existing(id);
    await prisma.account.updateMany({ where: { userId: user.id, providerId: WORKER_LINK }, data: { accountId: randomUUID() } });
    return `New link made for ${user.name}. Send it again; the old one has stopped.`;
  });
}
