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

const tight = (w: Word[], from: number, to: number, keep = new Set<number>()) =>
  tightenRange(w, { from, to }, { keepPauses: keep, holds: new Map(), events: [], fps: 30 });

const spans = (runs: ReturnType<typeof tightenRange>) =>
  runs.map((r) => [r.srcStart, r.srcEnd, r.words.map((w) => w.text).join(' ')]);

describe('tightenRange', () => {
  it('keeps words with short gaps in one run, padded and snapped to the 30 fps grid', () => {
    const w = words(['so', 1.0, 1.2], ['this', 1.3, 1.5], ['works', 1.6, 2.0]);
    const [run, ...rest] = tight(w, 0, 2);
    expect(rest).toEqual([]);
    // 1.0 − 0.05 pad → frame 28 (0.933 s); 2.0 + 0.05 → frame 62 (2.067 s).
    expect((run?.srcStart ?? 0) * 30).toBeCloseTo(28, 6);
    expect((run?.srcEnd ?? 0) * 30).toBeCloseTo(62, 6);
    expect(run?.words.map((x) => x.text)).toEqual(['so', 'this', 'works']);
  });

  it('does snap to the 60 fps grid when the source is 60 fps', () => {
    const w = words(['so', 1.0, 1.2], ['works', 1.3, 2.0]);
    const [run] = tightenRange(
      w,
      { from: 0, to: 1 },
      { keepPauses: new Set(), holds: new Map(), events: [], fps: 60 },
    );
    // 1.0 − 0.05 → frame 57 (0.95 s); 2.0 + 0.05 → frame 123 (2.05 s): finer than 30 fps allows.
    expect((run?.srcStart ?? 0) * 60).toBeCloseTo(57, 6);
    expect((run?.srcEnd ?? 0) * 60).toBeCloseTo(123, 6);
  });

  it('turns a pause over 0.3 s into a jump cut', () => {
    const w = words(['first', 0, 0.5], ['second', 1.5, 2.0]);
    expect(spans(tight(w, 0, 1)).map((s) => s[2])).toEqual(['first', 'second']);
  });

  it('keeps a marked pause, shortened to 0.6 s', () => {
    const w = words(['wait', 0, 0.5], ['what', 2.0, 2.4]);
    const runs = tight(w, 0, 1, new Set([1]));
    expect(runs.map((r) => r.words.map((x) => x.text))).toEqual([['wait'], ['what']]);
    const kept = (runs[0]?.srcEnd ?? 0) - 0.5 + (2.0 - (runs[1]?.srcStart ?? 0));
    expect(kept).toBeCloseTo(0.6, 1);
  });

  it('keeps a short marked pause in one run', () => {
    const w = words(['wait', 0, 0.5], ['what', 1.0, 1.4]);
    expect(tight(w, 0, 1, new Set([1]))).toHaveLength(1);
  });

  it('drops a filler word that stands alone between pauses', () => {
    const w = words(['so', 0, 0.3], ['um,', 0.6, 0.8], ['yes', 1.1, 1.4]);
    expect(spans(tight(w, 0, 2)).map((s) => s[2])).toEqual(['so', 'yes']);
  });

  it('keeps "um" inside fluent speech', () => {
    const w = words(['I', 0, 0.2], ['um', 0.25, 0.4], ['think', 0.45, 0.8]);
    expect(spans(tight(w, 0, 2))[0]?.[2]).toBe('I um think');
  });

  it('never pads into the neighbouring word', () => {
    const w = words(['before', 0, 0.98], ['in', 1.0, 1.2], ['after', 1.22, 1.5]);
    const [run] = tight(w, 1, 1);
    expect(run?.srcStart).toBeGreaterThanOrEqual(0.96);
    expect(run?.srcEnd).toBeLessThanOrEqual(1.24);
  });
});

describe('tightenRange with game sounds', () => {
  const event = (label: string, start: number, end: number) => ({
    label,
    start,
    end,
    confidence: 0.5,
  });
  // A word long before, then the reaction at 10 s, a 3 s pause, and more speech.
  const w = words(['earlier', 0, 1], ['no', 10, 10.5], ['way', 13.5, 14]);
  const game = (events: ReturnType<typeof event>[]) => ({
    keepPauses: new Set<number>(),
    holds: new Map<number, number>(),
    events,
    fps: 30,
  });
  const from = (...events: ReturnType<typeof event>[]) =>
    tightenRange(w, { from: 1, to: 2 }, game(events))[0]?.srcStart;

  it('does start the cut on a crash 2 s before the first word', () => {
    expect(from(event('crash', 8, 9.5))).toBeCloseTo(8, 6);
  });

  it('does start the cut 3 s before the first word at most', () => {
    expect(from(event('siren', 5, 9))).toBeCloseTo(7, 6);
  });

  it('does not lead in for laughter', () => {
    expect(from(event('laughter', 8, 9.5))).toBeCloseTo(9.95, 1);
  });

  it('does not lead in for a game sound that ended 5 s before', () => {
    expect(from(event('explosion', 4, 5))).toBeCloseTo(9.95, 1);
  });

  it('does keep a pause up to the end of a game sound in it', () => {
    const runs = tightenRange(w, { from: 1, to: 2 }, game([event('explosion', 11, 12.5)]));
    expect(runs.map((r) => r.srcEnd)[0]).toBeCloseTo(12.5, 6);
    expect(runs).toHaveLength(2);
  });

  it('does keep the whole pause when the game sound runs up to the next word', () => {
    expect(tightenRange(w, { from: 1, to: 2 }, game([event('crash', 11, 13.4)]))).toHaveLength(1);
  });
});
