import { describe, expect, it } from 'vitest';
import { measureReference, quantile, spreadOf } from './measure.ts';

const word = (start: number | null, end: number | null) => ({
  text: 'w',
  start,
  end,
  score: 0.9,
});
const shots = (starts: number[]) => ({
  shots: starts.map((start, index) => ({ index, start, end: starts[index + 1] ?? 20 })),
});

describe('measureReference', () => {
  // 20 s Short, 3 camera cuts, 10 aligned words starting at 0.5 s with 0.2 s between words and
  // one 1.5 s pause.
  const words = Array.from({ length: 10 }, (_, i) => {
    const start = 0.5 + i * 0.7 + (i >= 5 ? 1.3 : 0);
    return word(start, start + 0.5);
  });
  const measured = measureReference({ language: 'en', words }, shots([0, 5, 10, 15]), 20);

  it('counts camera cuts per 10 s', () => {
    expect(measured.cutsPer10s).toBe(1.5);
  });

  it('measures speech speed and when the speech starts', () => {
    expect(measured.wordsPerSecond).toBe(0.5);
    expect(measured.firstWordS).toBe(0.5);
  });

  it('takes the longest ordinary pause as the 90th-percentile gap', () => {
    // Gaps: eight of 0.2 s and one of 1.5 s → 0.2 + (1.5 − 0.2) × 0.2.
    expect(measured.pauseS).toBe(0.46);
  });

  it('ignores words the aligner could not place', () => {
    const unaligned = measureReference(
      { language: 'en', words: [word(null, null), word(2, 2.4)] },
      shots([0]),
      10,
    );
    expect([unaligned.wordsPerSecond, unaligned.firstWordS, unaligned.cutsPer10s]).toEqual([
      0.1, 2, 0,
    ]);
  });
});

describe('spreadOf', () => {
  it('gives the quartiles and median of each measure', () => {
    const at = (lengthS: number) => ({
      lengthS,
      cutsPer10s: 1,
      wordsPerSecond: 3,
      firstWordS: 0,
      pauseS: 0.3,
    });
    const spread = spreadOf([at(10), at(20), at(30), at(40), at(50)]);
    expect(spread.lengthS).toEqual({ p25: 20, median: 30, p75: 40 });
    expect(spread.wordsPerSecond).toEqual({ p25: 3, median: 3, p75: 3 });
  });
});

describe('quantile', () => {
  it('interpolates between neighbouring values', () => {
    expect(quantile([4, 1, 3, 2], 0.5)).toBe(2.5);
  });
});
