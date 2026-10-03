// Wall-clock times in a time zone, with no date library: posting slots and the nightly window are
// local times of day ("19:00"), stored and compared as UTC instants. Daylight saving is handled by
// asking Intl what the wall clock shows at an instant. Pure.

export type Day = { readonly y: number; readonly m: number; readonly d: number };

// The PC's own time zone.
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const formatters = new Map<string, Intl.DateTimeFormat>();
function wallClock(instant: Date, tz: string) {
  let format = formatters.get(tz);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      ...{ year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' },
    });
    formatters.set(tz, format);
  }
  const part = (type: string) =>
    Number(format.formatToParts(instant).find((p) => p.type === type)?.value ?? 0);
  return { y: part('year'), m: part('month'), d: part('day'), h: part('hour'), mi: part('minute') };
}

// How far the zone's wall clock is ahead of UTC at an instant (ms).
function offset(instant: number, tz: string): number {
  const w = wallClock(new Date(instant), tz);
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi) - Math.floor(instant / 60_000) * 60_000;
}

const minutesOf = (time: string) => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return h * 60 + m;
};

export function localToUtc(day: Day, time: string, tz: string): Date {
  const asUtc = Date.UTC(day.y, day.m - 1, day.d) + minutesOf(time) * 60_000;
  // Twice: the first guess can sit on the other side of a daylight-saving change.
  const first = asUtc - offset(asUtc, tz);
  return new Date(asUtc - offset(first, tz));
}

export function localDate(instant: Date, tz: string): Day {
  const { y, m, d } = wallClock(instant, tz);
  return { y, m, d };
}

export function addDays(day: Day, days: number): Day {
  const date = new Date(Date.UTC(day.y, day.m - 1, day.d + days));
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
}

// YouTube's daily quota resets at midnight Pacific time.
export function pacificDay(instant: Date): string {
  const { y, m, d } = localDate(instant, 'America/Los_Angeles');
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// From `start` up to (not including) `end`; a window can run across midnight.
export function inWindow(instant: Date, start: string, end: string, tz: string): boolean {
  const { h, mi } = wallClock(instant, tz);
  const now = h * 60 + mi;
  const [from, to] = [minutesOf(start), minutesOf(end)];
  return from <= to ? now >= from && now < to : now >= from || now < to;
}
