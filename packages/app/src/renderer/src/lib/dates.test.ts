import { describe, expect, it } from 'vitest';
import { dayLabel, timeOf } from './dates.ts';

// Local times, so the tests pass in any time zone.
const local = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute);

describe('dayLabel', () => {
  const now = local(4, 15);

  it('says today or tomorrow for the next two days', () => {
    expect(dayLabel(local(4, 21, 30).toISOString(), now)).toBe('Today');
    expect(dayLabel(local(5, 2, 30).toISOString(), now)).toBe('Tomorrow');
  });

  it('gives the weekday and date further out, and in the past', () => {
    expect(dayLabel(local(6, 6, 30).toISOString(), now)).toBe('Tue 6 Oct');
    expect(dayLabel(local(2, 6, 30).toISOString(), now)).toBe('Fri 2 Oct');
  });
});

describe('timeOf', () => {
  it('is the local 24-hour time', () => {
    expect(timeOf(local(5, 2, 30).toISOString())).toBe('02:30');
  });
});
