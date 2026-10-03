import { describe, expect, it } from 'vitest';
import { addDays, inWindow, localDate, localToUtc, pacificDay } from './time.ts';

describe('localToUtc', () => {
  it('turns a local slot time into a UTC instant', () => {
    const day = { y: 2026, m: 10, d: 3 };
    expect(localToUtc(day, '19:00', 'Asia/Kolkata').toISOString()).toBe('2026-10-03T13:30:00.000Z');
  });

  it('follows daylight saving time across the change', () => {
    // New York moves its clocks forward on 2026-03-08.
    const before = localToUtc({ y: 2026, m: 3, d: 7 }, '12:00', 'America/New_York');
    const after = localToUtc({ y: 2026, m: 3, d: 9 }, '12:00', 'America/New_York');
    expect([before.toISOString(), after.toISOString()]).toEqual([
      '2026-03-07T17:00:00.000Z',
      '2026-03-09T16:00:00.000Z',
    ]);
  });
});

describe('localDate and addDays', () => {
  it('gives the calendar day in the time zone, and moves across month ends', () => {
    const day = localDate(new Date('2026-10-31T20:00:00Z'), 'Asia/Kolkata');
    expect(day).toEqual({ y: 2026, m: 11, d: 1 });
    expect(addDays({ y: 2026, m: 10, d: 31 }, 1)).toEqual({ y: 2026, m: 11, d: 1 });
  });
});

describe('pacificDay', () => {
  it('is the quota day, which resets at midnight Pacific time', () => {
    expect(pacificDay(new Date('2026-10-03T06:59:00Z'))).toBe('2026-10-02');
    expect(pacificDay(new Date('2026-10-03T07:00:00Z'))).toBe('2026-10-03');
  });
});

describe('inWindow', () => {
  const at = (iso: string) => new Date(iso);

  it('is inside the nightly window from its start up to its end', () => {
    expect(inWindow(at('2026-10-03T07:59:00Z'), '00:00', '08:00', 'UTC')).toBe(true);
    expect(inWindow(at('2026-10-03T08:00:00Z'), '00:00', '08:00', 'UTC')).toBe(false);
  });

  it('handles a window across midnight', () => {
    expect(inWindow(at('2026-10-03T02:00:00Z'), '23:00', '07:00', 'UTC')).toBe(true);
    expect(inWindow(at('2026-10-03T12:00:00Z'), '23:00', '07:00', 'UTC')).toBe(false);
  });

  it('uses local time', () => {
    // 01:00 in India is 19:30 UTC the day before.
    expect(inWindow(at('2026-10-02T19:30:00Z'), '00:00', '08:00', 'Asia/Kolkata')).toBe(true);
  });
});
