// Which days of a posted Short's stats to ask YouTube Analytics for (product-plan §6 S13). Every
// Short is judged on its first 7 days (publish day + 6), so old and new Shorts compare fairly.
// Analytics days are Pacific days and arrive 2–3 days late. Pure.
import { pacificDay } from '../posting/time.ts';

const WEEK_DAYS = 7;
// Before this many days there is nothing worth asking for.
const FIRST_ASK_DAYS = 2;
// The week plus YouTube's delay: from then on the numbers no longer change.
const FINAL_DAYS = 10;

export type StatsWindow = { readonly start: string; readonly end: string; readonly final: boolean };

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

export function statsWindow(publishAt: string, now: Date): StatsWindow | null {
  const start = pacificDay(new Date(publishAt));
  const today = pacificDay(now);
  const age = daysBetween(start, today);
  if (age < FIRST_ASK_DAYS) {
    return null;
  }
  // Pacific days as YYYY-MM-DD, counted as UTC dates (no time zone shifts).
  const lastDay = new Date(Date.parse(start) + (WEEK_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);
  return { start, end: lastDay < today ? lastDay : today, final: age >= FINAL_DAYS };
}
