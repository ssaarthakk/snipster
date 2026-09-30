// Pure measurements of a reference Short, and their spread across a niche (product-plan §8).
import type { AsrOutput, Measures, Shots, Spread } from '@snipster/shared';

const round = (n: number) => Math.round(n * 100) / 100;

// Linear interpolation between the closest ranks.
export function quantile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const low = sorted[Math.floor(at)] ?? 0;
  const high = sorted[Math.ceil(at)] ?? low;
  return low + (high - low) * (at - Math.floor(at));
}

export function measureReference(asr: AsrOutput, shots: Shots, durationS: number): Measures {
  const words = asr.words.flatMap((w) =>
    w.start === null || w.end === null ? [] : [{ start: w.start, end: w.end }],
  );
  const gaps = words.slice(1).map((w, i) => Math.max(0, w.start - (words[i]?.end ?? w.start)));
  const perSecond = (count: number) => (durationS > 0 ? count / durationS : 0);
  return {
    lengthS: round(durationS),
    cutsPer10s: round(perSecond(Math.max(0, shots.shots.length - 1)) * 10),
    wordsPerSecond: round(perSecond(words.length)),
    firstWordS: round(words[0]?.start ?? durationS),
    pauseS: round(gaps.length ? quantile(gaps, 0.9) : 0),
  };
}

export function spreadOf(measures: readonly Measures[]): Record<keyof Measures, Spread> {
  const spread = (key: keyof Measures): Spread => {
    const values = measures.map((m) => m[key]);
    return {
      p25: round(quantile(values, 0.25)),
      median: round(quantile(values, 0.5)),
      p75: round(quantile(values, 0.75)),
    };
  };
  return {
    lengthS: spread('lengthS'),
    cutsPer10s: spread('cutsPer10s'),
    wordsPerSecond: spread('wordsPerSecond'),
    firstWordS: spread('firstWordS'),
    pauseS: spread('pauseS'),
  };
}
