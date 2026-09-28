import { describe, expect, it } from 'vitest';
import { finds, scoreEpisode } from './score.ts';

const span = (start: number, end: number) => [{ start, end }];

describe('finds', () => {
  it('needs half of the official Short and a quarter of the candidate', () => {
    expect(finds(span(0, 60), span(10, 40))).toBe(true);
    expect(finds(span(0, 30), span(20, 50))).toBe(false);
    expect(finds(span(0, 200), span(10, 40))).toBe(false);
  });
});

describe('scoreEpisode', () => {
  it('counts found Shorts overall, in the top 5 and 8, reciprocal ranks and per pass', () => {
    const ranked = Array.from({ length: 10 }, (_, i) => span(i * 100, i * 100 + 50));
    const score = scoreEpisode({
      officials: [span(10, 40), span(610, 640), span(910, 940), span(5000, 5030)],
      ranked,
      passes: [[span(0, 50)], [], [span(900, 950), span(600, 650)]],
    });
    expect(score).toEqual({
      officials: 4,
      found: 3,
      top5: 1,
      top8: 2,
      reciprocalRanks: 1 + 1 / 7 + 1 / 10,
      byPass: [1, 0, 2],
    });
  });
});
