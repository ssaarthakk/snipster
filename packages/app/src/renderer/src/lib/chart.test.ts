import { describe, expect, it } from 'vitest';
import { CHART, chart } from './chart.ts';

const point = (version: string | null, pct: number) => ({ version, pct });

describe('chart', () => {
  it('spreads the Shorts evenly from left to right in posting order', () => {
    const { dots } = chart([point(null, 50), point(null, 60), point(null, 70)]);
    expect(dots.map((d) => d.x)).toEqual([CHART.left, (CHART.left + CHART.right) / 2, CHART.right]);
  });

  it('puts higher percentages higher up', () => {
    const { dots } = chart([point(null, 50), point(null, 70)]);
    expect(dots[1]?.y).toBeLessThan(dots[0]?.y ?? 0);
  });

  it('splits the run into one segment per style version, with its average and a divider', () => {
    const { segments } = chart([
      point(null, 50),
      point(null, 60),
      point('v2', 70),
      point('v2', 80),
      point('v2', 90),
    ]);
    expect(segments.map((s) => [s.version, s.from, s.to, s.avg])).toEqual([
      [null, 0, 1, 55],
      ['v2', 2, 4, 80],
    ]);
    expect(segments[0]?.divider).toBeNull();
    expect(segments[1]?.divider).toBeGreaterThan(segments[0]?.x2 ?? 0);
  });

  it('keeps the scale wide enough for Shorts watched past 100% (loops)', () => {
    const { lo, hi } = chart([point(null, 35), point(null, 140)]);
    expect(lo).toBeLessThanOrEqual(30);
    expect(hi).toBeGreaterThanOrEqual(140);
  });
});
