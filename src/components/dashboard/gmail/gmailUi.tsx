"use client";

import type { ReactNode } from "react";
import { mailCategoryLabels, type MailCategory } from "@/lib/gmail/category";
import { cn } from "@/lib/utils";

const zone = "Asia/Kolkata";
const avatarColors = ["#1a73e8", "#d93025", "#188038", "#e37400", "#9334e6", "#007b83", "#c5221f", "#3949ab", "#b06000", "#c2185b"];

export function senderParts(sender: string) {
  const email = (sender.match(/<([^>]+)>/)?.[1] || sender.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0] || "").trim().toLowerCase();
  const name = sender.replace(/<[^>]*>/g, "").trim().replace(/^["']|["']$/g, "").trim() || email || sender;
  return { name, email };
}

export function MailAvatar({ name, seed, size = 40, className }: { name: string; seed?: string; size?: number; className?: string }) {
  const key = (seed || name).toLowerCase();
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const initial = (name.match(/[a-z0-9]/i)?.[0] || "?").toUpperCase();
  return <span aria-hidden="true" style={{ width: size, height: size, background: avatarColors[hash % avatarColors.length], fontSize: size * 0.45 }}
    className={cn("inline-flex shrink-0 select-none items-center justify-center rounded-full font-medium text-white", className)}>{initial}</span>;
}

const dayKey = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(date);

/** Gmail list dates: time today, "12 Dec" this year, "12/12/24" otherwise. */
export function listDate(value: string) {
  const date = new Date(value);
  const now = new Date();
  if (dayKey(date) === dayKey(now)) return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(date);
  if (dayKey(date).slice(0, 4) === dayKey(now).slice(0, 4)) return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: zone }).format(date);
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: zone }).format(date);
}

export function relativeTime(value: string) {
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (seconds < 60) return "just now";
  if (seconds < 3600) return format.format(-Math.round(seconds / 60), "minute");
  if (seconds < 86_400) return format.format(-Math.round(seconds / 3600), "hour");
  if (seconds < 30 * 86_400) return format.format(-Math.round(seconds / 86_400), "day");
  return "";
}

export function messageDate(value: string) {
  const formatted = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone }).format(new Date(value)).replace(/\b(am|pm)\b/, part => part.toUpperCase());
  const relative = relativeTime(value);
  return relative ? `${formatted} (${relative})` : formatted;
}

export const fullDate = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeStyle: "short", timeZone: zone }).format(new Date(value));

const addressPattern = /[\w.!#$%&'*+/=?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+/g;
export const addressesIn = (value: string) => [...new Set((value.match(addressPattern) || []).map(address => address.toLowerCase()))];
export const validAddress = (value: string) => /^[\w.!#$%&'*+/=?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+$/.test(value);

/** Short name for a mailbox: "info" for info@company.com, or the full address when two would look the same. */
export function mailboxName(email: string, all: { email: string }[]) {
  const name = email.split("@")[0];
  return all.filter(mailbox => mailbox.email.split("@")[0].toLowerCase() === name.toLowerCase()).length > 1 ? email : name;
}

/** Names for a To/Cc header, with the mailbox shown as "me". */
export function recipientSummary(value: string, mailbox: string) {
  const parts = value.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(part => part.trim()).filter(Boolean);
  return parts.map(part => {
    const { name, email } = senderParts(part);
    return email && email === mailbox.toLowerCase() ? "me" : name.split(/\s+/)[0] || email;
  }).join(", ") || "undisclosed recipients";
}

/** Splits plain-text email into the new text and its trailing quoted history. */
export function splitQuoted(text: string) {
  const markers = [/^On .{3,200}wrote:\s*$/m, /^-{2,}\s*Original Message\s*-{2,}/im, /^From: .+\n(?:Sent|Date): /m, /^_{10,}\s*$/m];
  let index = -1;
  for (const marker of markers) {
    const match = marker.exec(text);
    if (match && match.index > 0 && (index < 0 || match.index < index)) index = match.index;
  }
  if (index < 0) {
    const quoted = /(?:^|\n)((?:>.*(?:\n|$))+)\s*$/.exec(text);
    if (quoted && quoted.index > 0) index = quoted.index;
  }
  return index > 0 ? { main: text.slice(0, index).trimEnd(), quoted: text.slice(index).trim() } : { main: text, quoted: "" };
}

export function MailLabel({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "blue" | "amber" | "green" }) {
  return <span className={cn("inline-flex h-5 max-w-40 shrink-0 items-center truncate rounded px-1.5 text-xs font-normal leading-5", {
    neutral: "bg-(--gm-chip) text-(--gm-text)", blue: "bg-[#e8f0fe] text-[#174ea6]", amber: "bg-[#fef7e0] text-[#8a4b00]", green: "bg-[#e6f4ea] text-[#0d652d]",
  }[tone])}>{children}</span>;
}

/** One colour per tag, the same in the list, the menu and the open email. */
export const categoryColor: Record<MailCategory, string> = { ENQUIRY: "#9334e6", PURCHASE_ORDER: "#188038", QUOTATION_REPLY: "#1a73e8", ORDER_UPDATE: "#e37400", SUPPLIER: "#7b5e57", OTHER: "#80868b" };
export function CategoryTag({ category }: { category: string | null }) {
  const key = category as MailCategory;
  if (!category || !mailCategoryLabels[key]) return null;
  return <span className="inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border border-(--gm-border) px-2 text-xs font-normal leading-5 text-(--gm-text)" style={{ backgroundColor: `color-mix(in srgb, ${categoryColor[key]} 14%, transparent)` }}><span className="size-2 rounded-full" style={{ background: categoryColor[key] }} aria-hidden="true" />{mailCategoryLabels[key]}</span>;
}

export const statusLabel = { NEW: "New", IN_PROGRESS: "In progress", DONE: "Done" } as const;
export const statusTone = { NEW: "blue", IN_PROGRESS: "amber", DONE: "green" } as const;

/** Shortcuts are ignored while typing, in menus and in dialogs. */
export function ignoreShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return true;
  const target = event.target instanceof Element ? event.target : null;
  return !!target?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='dialog'], [role='menu'], [role='listbox']");
}

export const gmailIconButton = "inline-flex size-10 shrink-0 items-center justify-center rounded-full text-(--gm-muted) transition-colors hover:bg-(--gm-text)/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary) disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-5";
export const gmailPillButton = "inline-flex h-9 items-center gap-2 rounded-full border border-(--gm-outline) px-4 text-sm font-medium text-(--gm-muted) transition-colors hover:bg-(--gm-text)/6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--gm-primary) disabled:opacity-50 [&_svg]:size-[18px]";

export type MailTheme = "light" | "dark";
const palettes: Record<MailTheme, Record<string, string>> = {
  light: {
    "--gm-app": "#f6f8fc", "--gm-surface": "#ffffff", "--gm-read": "#f2f6fc", "--gm-selected": "#c2dbff", "--gm-search": "#e9eef6",
    "--gm-text": "#1f1f1f", "--gm-muted": "#444746", "--gm-border": "#e0e0e0", "--gm-outline": "#747775", "--gm-chip": "#e8eaed",
    "--gm-compose": "#c2e7ff", "--gm-compose-text": "#001d35", "--gm-active": "#d3e3fd", "--gm-active-hover": "#c2d7fa",
    "--gm-primary": "#0b57d0", "--gm-on-primary": "#ffffff",
  },
  dark: {
    "--gm-app": "#131314", "--gm-surface": "#1e1f20", "--gm-read": "#191a1b", "--gm-selected": "#0b3a62", "--gm-search": "#282a2c",
    "--gm-text": "#e3e3e3", "--gm-muted": "#c4c7c5", "--gm-border": "#3c4043", "--gm-outline": "#8e918f", "--gm-chip": "#444746",
    "--gm-compose": "#004a77", "--gm-compose-text": "#c2e7ff", "--gm-active": "#004a77", "--gm-active-hover": "#005a91",
    "--gm-primary": "#a8c7fa", "--gm-on-primary": "#062e6f",
  },
};
export const mailPalette = (theme: MailTheme) => palettes[theme];

/** Portalled menus and popovers read the palette from the document root. */
export const gmailMenu = "border-(--gm-border) bg-(--gm-surface) text-(--gm-text) [&_[role=menuitem]:focus]:bg-(--gm-text)/8 [&_[role=menuitem]:focus]:text-(--gm-text) [&_[role=menuitem]_svg]:text-(--gm-muted)";
/** Shared dashboard controls restyled as Gmail pill buttons inside the mail panels. */
export const gmailControls = "[&_[data-slot=button]]:rounded-full [&_[data-slot=button]]:border-(--gm-outline) [&_[data-slot=button]]:bg-transparent [&_[data-slot=button]]:text-(--gm-primary) [&_[data-slot=button]]:shadow-none [&_[data-slot=button]:hover]:bg-(--gm-primary)/8 [&_.bg-background]:bg-(--gm-read) [&_[data-slot=badge]]:border-(--gm-border) [&_[data-slot=badge]]:text-(--gm-muted) [&_[data-slot=select-trigger]]:border-(--gm-border) [&_[data-slot=select-trigger]]:bg-transparent [&_[data-slot=select-trigger]]:text-(--gm-text) [&_.text-muted-foreground]:text-(--gm-muted)";
