import type { Word } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { tightenRange } from './tighten.ts';

// [text, start, end] → transcript words with global indices.
const words = (...rows: [string, number, number][]): Word[] =>
  rows.map(([text, start, end], index) => ({
    index,
    text,
    start,
    end,
    confidence: 0.9,
    speaker: 'A',
  }));

const spans = (runs: ReturnType<typeof tightenRange>) =>
  runs.map((r) => [r.srcStart, r.srcEnd, r.words.map((w) => w.text).join(' ')]);

describe('tightenRange', () => {
  it('keeps words with short gaps in one run, padded and snapped to the 30 fps grid', () => {
    const w = words(['so', 1.0, 1.2], ['this', 1.3, 1.5], ['works', 1.6, 2.0]);
    const [run, ...rest] = tightenRange(w, 0, 2, new Set());
    expect(rest).toEqual([]);
    // 1.0 − 0.05 pad → frame 28 (0.933 s); 2.0 + 0.05 → frame 62 (2.067 s).
    expect((run?.srcStart ?? 0) * 30).toBeCloseTo(28, 6);
    expect((run?.srcEnd ?? 0) * 30).toBeCloseTo(62, 6);
    expect(run?.words.map((x) => x.text)).toEqual(['so', 'this', 'works']);
  });

  it('turns a pause over 0.3 s into a jump cut', () => {
    const w = words(['first', 0, 0.5], ['second', 1.5, 2.0]);
    expect(spans(tightenRange(w, 0, 1, new Set())).map((s) => s[2])).toEqual(['first', 'second']);
  });

  it('keeps a marked pause, shortened to 0.6 s', () => {
    const w = words(['wait', 0, 0.5], ['what', 2.0, 2.4]);
    const runs = tightenRange(w, 0, 1, new Set([1]));
    expect(runs.map((r) => r.words.map((x) => x.text))).toEqual([['wait'], ['what']]);
    const kept = (runs[0]?.srcEnd ?? 0) - 0.5 + (2.0 - (runs[1]?.srcStart ?? 0));
    expect(kept).toBeCloseTo(0.6, 1);
  });

  it('keeps a short marked pause in one run', () => {
    const w = words(['wait', 0, 0.5], ['what', 1.0, 1.4]);
    expect(tightenRange(w, 0, 1, new Set([1]))).toHaveLength(1);
  });

  it('drops a filler word that stands alone between pauses', () => {
    const w = words(['so', 0, 0.3], ['um,', 0.6, 0.8], ['yes', 1.1, 1.4]);
    expect(spans(tightenRange(w, 0, 2, new Set())).map((s) => s[2])).toEqual(['so', 'yes']);
  });

  it('keeps "um" inside fluent speech', () => {
    const w = words(['I', 0, 0.2], ['um', 0.25, 0.4], ['think', 0.45, 0.8]);
    expect(spans(tightenRange(w, 0, 2, new Set()))[0]?.[2]).toBe('I um think');
  });

  it('never pads into the neighbouring word', () => {
    const w = words(['before', 0, 0.98], ['in', 1.0, 1.2], ['after', 1.22, 1.5]);
    const [run] = tightenRange(w, 1, 1, new Set());
    expect(run?.srcStart).toBeGreaterThanOrEqual(0.96);
    expect(run?.srcEnd).toBeLessThanOrEqual(1.24);
  });
});
