import type { GRADES } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { pickDistinct, pickGraded } from './pick.ts';

// A moment of three 10 s sentences.
const merged = (id: string, from: number, to: number) => ({
  id,
  ranges: [{ from, to }],
  spans: [{ start: from * 10, end: to * 10 + 10 }],
  durationS: (to - from + 1) * 10,
  score: 70,
  lenses: ['story' as const],
  hook: `hook ${id}`,
  payoff: `payoff ${id}`,
  reasons: [`story: ${id}`],
});

describe('pickGraded', () => {
  const ranked = [merged('a', 0, 2), { ...merged('b', 30, 32), flags: ['unclear'] }];
  const grade = (id: string, grade: (typeof GRADES)[number]) => ({
    id,
    grade,
    kind: 'chaos' as const,
    reason: `${id} reason`,
  });
  const picked = (grades: ReturnType<typeof grade>[], live: boolean) =>
    pickGraded(ranked, grades, live).map((p) => [p.candidate.id, p.flags]);

  it('does take the strong moments with the flags they carry', () => {
    expect(picked([grade('a', 'weak'), grade('b', 'strong')], false)).toEqual([['b', ['unclear']]]);
  });

  it('does take nothing from a VOD with no strong moment', () => {
    expect(picked([grade('a', 'weak'), grade('b', 'maybe')], false)).toEqual([]);
  });

  it('does take a live cut’s best-ranked maybe before a better-ranked weak one', () => {
    expect(picked([grade('a', 'weak'), grade('b', 'maybe')], true)).toEqual([
      ['b', ['unclear', 'Graded maybe: b reason']],
    ]);
  });

  it('does take a live cut’s best-ranked moment when the grades are missing', () => {
    expect(picked([], true)).toEqual([['a', ['It was not graded.']]]);
  });
});

describe('pickDistinct', () => {
  it('skips a moment within 3 minutes of a better-ranked one', () => {
    const at = (id: string, start: number) => merged(id, start / 10, start / 10 + 2);
    const ranked = [at('a', 1000), at('b', 1100), at('c', 1400), at('d', 2000)];
    expect(pickDistinct(ranked, 3, 7200).map((c) => c.id)).toEqual(['a', 'c', 'd']);
  });

  it('uses a smaller gap in a short video', () => {
    const at = (id: string, start: number) => merged(id, start / 10, start / 10 + 2);
    // A 20 minute video: the gap is 120 s, so a moment 120 s after the previous one ends counts.
    const ranked = [at('a', 0), at('b', 150), at('c', 300)];
    expect(pickDistinct(ranked, 3, 1200).map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });
});
