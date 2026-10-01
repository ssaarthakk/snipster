import type { Failure, Rating } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { judgementOf } from '../review/verdict.ts';
import { calibrate } from './calibration.ts';

// Short n cuts [100 n, 100 n + 30]; judged with the given failures, or not judged (null).
const short = (n: number, failures: Failure[] | null) => ({
  nn: `0${n}`,
  title: `Short ${n}`,
  spans: [{ start: n * 100, end: n * 100 + 30 }],
  ...(failures
    ? {
        judge: judgementOf({
          failures: failures.map((kind) => ({ kind, detail: 'cut off' })),
          summary: '',
        }),
      }
    : {}),
});
const rated = (...ratings: Rating[]) => ({
  ratings: ratings.map((rating, i) => ({
    spans: [{ start: (i + 1) * 100, end: (i + 1) * 100 + 30 }],
    rating,
    note: '',
    ratedAt: '',
  })),
});

describe('calibrate', () => {
  it('expects the gate to hold what you rated Bad and post the rest', () => {
    const shorts = [short(1, []), short(2, []), short(3, ['ending']), short(4, ['framing'])];
    const result = calibrate(shorts, rated('good', 'ok', 'bad', 'good'));
    expect(result).toMatchObject({ compared: 4, agreeing: 3, badPassed: 0, likedFlagged: 1 });
    expect(result.disagreements).toEqual(["04 'Short 4': you good, gate: framing: cut off"]);
  });

  it('counts a Bad Short it would post', () => {
    expect(calibrate([short(1, [])], rated('bad')).badPassed).toBe(1);
  });

  it('does not count a clean Short held only by the posts-per-video cap', () => {
    const capped = {
      ...short(1, []),
      judge: { failures: [], summary: '', verdict: 'hold' as const },
    };
    expect(calibrate([capped], rated('good')).likedFlagged).toBe(0);
  });

  it('skips Shorts that are unrated or unjudged', () => {
    expect(calibrate([short(1, null), short(2, [])], rated('good')).compared).toBe(0);
  });
});
