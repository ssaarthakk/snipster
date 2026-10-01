// The safety gate (product-plan §6 S11) against your ratings of the same finished Shorts: it should
// flag a failure in what you rated Bad and in nothing else. Both mistakes are counted: a Bad Short
// it lets through, and a Short you liked that it flags (a false alarm). A clean Short held only by
// the posts-per-video cap is not a gate decision, so it counts as passed.
import type { Judgments, ShortEntry, Span } from '@snipster/shared';
import { ratingFor } from './judged.ts';

export type Calibration = {
  readonly compared: number;
  readonly agreeing: number;
  readonly badPassed: number;
  readonly likedFlagged: number;
  // "02 'Title': you good, gate: ending: stops before the reveal"
  readonly disagreements: readonly string[];
};

type JudgedShort = Pick<ShortEntry, 'nn' | 'title' | 'judge'> & { readonly spans: readonly Span[] };

export function calibrate(shorts: readonly JudgedShort[], judgments: Judgments): Calibration {
  const pairs = shorts.flatMap((short) => {
    const rating = ratingFor(short.spans, judgments)?.rating;
    return rating && short.judge ? [{ short, rating, judge: short.judge }] : [];
  });
  const wrong = pairs.filter((p) => (p.rating === 'bad') !== p.judge.failures.length > 0);
  const why = (p: (typeof pairs)[number]) =>
    p.judge.failures.map((f) => `${f.kind}: ${f.detail}`).join('; ') || 'no failures';
  return {
    compared: pairs.length,
    agreeing: pairs.length - wrong.length,
    badPassed: wrong.filter((p) => p.rating === 'bad').length,
    likedFlagged: wrong.filter((p) => p.rating !== 'bad').length,
    disagreements: wrong.map(
      (p) => `${p.short.nn} '${p.short.title ?? ''}': you ${p.rating}, gate: ${why(p)}`,
    ),
  };
}
