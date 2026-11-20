import type { AudioEvents, Word } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { isAction } from './action.ts';

// [start, end] → transcript words with global indices.
const words = (...rows: [number, number][]): Word[] =>
  rows.map(([start, end], index) => ({
    index,
    text: 'yo',
    start,
    end,
    confidence: 0.9,
    speaker: 'A',
  }));

const event = (label: string, start: number, end: number): AudioEvents['events'][number] => ({
  label,
  start,
  end,
  confidence: 0.8,
});

// One 20 s piece; talking all the way through unless a test leaves a gap.
const pieces = [{ srcStart: 0, srcEnd: 20 }];
const talking = words(
  ...Array.from({ length: 40 }, (_, i): [number, number] => [i / 2, i / 2 + 0.5]),
);

describe('isAction', () => {
  it('is false when the streamer talks through the whole Short', () => {
    expect(isAction(pieces, talking, [])).toBe(false);
  });

  it('is true when game sounds cover a quarter of the Short', () => {
    expect(isAction(pieces, talking, [event('crash', 2, 5), event('siren', 10, 12)])).toBe(true);
  });

  it('ignores reaction sounds such as laughter', () => {
    expect(isAction(pieces, talking, [event('laughter', 2, 10)])).toBe(false);
  });

  it('counts speechless stretches over 1 s, and not shorter pauses', () => {
    // Silent 4–9 s: 5 of 20 s.
    const quiet = words([0, 4], [9, 20]);
    expect(isAction(pieces, quiet, [])).toBe(true);
    // Twelve 0.9 s pauses: 10.8 s silent in all, but none counts.
    const choppy = words(
      ...Array.from({ length: 13 }, (_, i): [number, number] => [i * 1.5, i * 1.5 + 0.6]),
    );
    expect(isAction(pieces, choppy, [])).toBe(false);
  });

  it('counts a game sound during a speechless stretch once', () => {
    // Silent 4–8 s with a crash in it: 4 of 20 s, under a quarter.
    expect(isAction(pieces, words([0, 4], [8, 20]), [event('crash', 5, 7)])).toBe(false);
  });

  it('counts only the parts inside the Short’s pieces', () => {
    expect(isAction(pieces, talking, [event('explosion', 18, 40)])).toBe(false);
  });
});

describe('isAction with ticks', () => {
  it('does call a tick-only Short action', () => {
    const ticks: Word[] = Array.from({ length: 20 }, (_, i) => ({
      index: i,
      text: '',
      start: i,
      end: i + 1,
      confidence: 1,
      speaker: '',
      silent: true,
    }));
    expect(isAction(pieces, ticks, [])).toBe(true);
  });
});
