import { describe, expect, it } from 'vitest';
import { panKeys, tripod } from './tripod.ts';

// A 1920 px wide source with a 1000 px crop: deadzone 250 px, slow pan 9.6 px and fast 48 px per
// 0.1 s sample.
const VIEW = { cropW: 1000, frameW: 1920 };
const steps = (centres: readonly number[]) => centres.slice(1).map((x, i) => x - (centres[i] ?? 0));

describe('tripod', () => {
  it('holds still while the target stays inside the deadzone', () => {
    expect(tripod([960, 1100, 1200, 1150, 1000], VIEW)).toEqual([960, 960, 960, 960, 960]);
  });

  it('ignores a lone jump that does not repeat in 3 samples', () => {
    expect(tripod([960, 1400, 960, 960, 960, 960], VIEW)).toEqual(Array(6).fill(960));
  });

  it('pans slowly towards a confirmed target and stops at the deadzone edge', () => {
    const centres = tripod([960, ...Array(80).fill(1300)], VIEW);
    expect(Math.max(...steps(centres))).toBeCloseTo(9.6, 5);
    const gap = 1300 - (centres.at(-1) ?? 0);
    expect(gap).toBeLessThanOrEqual(250);
    expect(gap).toBeGreaterThan(250 - 9.6);
  });

  it('pans fast when the target is more than half a crop away', () => {
    const centres = tripod([700, ...Array(20).fill(1420)], VIEW);
    expect(Math.max(...steps(centres))).toBeCloseTo(48, 5);
  });

  it('starts on the first target, kept inside the frame', () => {
    expect(tripod([1900], VIEW)).toEqual([1420]);
  });
});

describe('panKeys', () => {
  it('keeps only the points where the pan changes speed, as crop x', () => {
    expect(panKeys([960, 960, 970, 980, 990], 1000)).toEqual([
      { clipT: 0, x: 460 },
      { clipT: 0.1, x: 460 },
      { clipT: 0.4, x: 490 },
    ]);
  });
});
