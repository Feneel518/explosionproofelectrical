import type { Section } from "./rules";

export type HistoryItem = { key: string; name: string; hindi: string; photoUrl: string | null; section: Section; qty: number; bad: boolean };
/** `total` counts good pieces only, `bad` the rejected ones. */
export type HistoryDay = { date: string; total: number; bad: number; items: HistoryItem[] };
/** One month of a worker's own work, newest day first. `before` and `after` are the nearest months that have work. */
export type WorkerHistory = { month: string; total: number; bad: number; days: HistoryDay[]; before: string | null; after: string | null };

export const isMonth = (value: unknown): value is string => typeof value === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
export const dayOf = (at: Date) => at.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export function monthRange(month: string) {
  const [year, number] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
  return { start: new Date(`${month}-01T00:00:00+05:30`), end: new Date(`${next}-01T00:00:00+05:30`) };
}

/** Puts entries under their day, with the same work on the same item added together. Give the newest first. */
export function groupDays(entries: (HistoryItem & { at: Date })[]): HistoryDay[] {
  const days = new Map<string, HistoryDay>();
  for (const { at, ...item } of entries) {
    const date = dayOf(at);
    const day = days.get(date) ?? { date, total: 0, bad: 0, items: [] };
    days.set(date, day);
    day[item.bad ? "bad" : "total"] += item.qty;
    const same = day.items.find((row) => row.key === item.key && row.section === item.section && row.bad === item.bad);
    if (same) same.qty += item.qty; else day.items.push({ ...item });
  }
  return [...days.values()];
}

const named = (locale: string, options: Intl.DateTimeFormatOptions) => (date: string) => new Date(`${date}T12:00:00+05:30`).toLocaleDateString(locale, { ...options, timeZone: "Asia/Kolkata" });
const HINDI = "hi-IN-u-nu-latn";
const DAY = { weekday: "long", day: "numeric", month: "long" } as const, MONTH = { month: "long", year: "numeric" } as const;
/** [Hindi, English] for a day "2027-01-02" and a month "2027-01". */
export const dayWords = (date: string): [string, string] => [named(HINDI, DAY)(date), named("en-IN", DAY)(date)];
export const monthWords = (month: string): [string, string] => [named(HINDI, MONTH)(`${month}-15`), named("en-IN", MONTH)(`${month}-15`)];
