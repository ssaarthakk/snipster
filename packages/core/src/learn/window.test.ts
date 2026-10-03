import { describe, expect, it } from 'vitest';
import { statsWindow } from './window.ts';

// Published 2026-10-01 at 12:00 Pacific (19:00 UTC).
const PUBLISHED = '2026-10-01T19:00:00.000Z';
const at = (iso: string) => new Date(iso);

describe('statsWindow', () => {
  it('does not ask for stats before the Short’s second day', () => {
    expect(statsWindow(PUBLISHED, at('2026-10-02T20:00:00Z'))).toBeNull();
  });

  it('covers the publish day up to today while the first week runs', () => {
    expect(statsWindow(PUBLISHED, at('2026-10-04T20:00:00Z'))).toEqual({
      start: '2026-10-01',
      end: '2026-10-04',
      final: false,
    });
  });

  it('stops at the seventh day, and is final once YouTube’s delay has passed', () => {
    expect(statsWindow(PUBLISHED, at('2026-10-09T20:00:00Z'))).toEqual({
      start: '2026-10-01',
      end: '2026-10-07',
      final: false,
    });
    expect(statsWindow(PUBLISHED, at('2026-10-11T20:00:00Z'))?.final).toBe(true);
  });

  it('counts days in Pacific time, as YouTube Analytics does', () => {
    // 05:00 UTC on Oct 2 is still Oct 1 in California.
    expect(statsWindow('2026-10-02T05:00:00Z', at('2026-10-04T08:00:00Z'))?.start).toBe(
      '2026-10-01',
    );
  });
});
