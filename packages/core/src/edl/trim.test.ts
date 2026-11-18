import type { EdlIntent, Word } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { trimIntent } from './trim.ts';

// Word i spans [0.5 i, 0.5 i + 0.3]: a second is two words.
const words: Word[] = Array.from({ length: 60 }, (_, i) => ({
  text: `w${i}`,
  start: i * 0.5,
  end: i * 0.5 + 0.3,
  speaker: 'S1',
  index: i,
  confidence: 1,
}));
const window = { first: 5, last: 50 };
const intent = (extra: Partial<EdlIntent> = {}): EdlIntent => ({
  skip: null,
  hook: null,
  segments: [
    { from: 10, to: 20 },
    { from: 25, to: 40 },
  ],
  format: 'single',
  freezeAt: null,
  hookOptions: [],
  hookText: null,
  narration: [],
  keepPauses: [],
  thumbnailWord: 12,
  why: '',
  meta: { title: 't', description: '', hashtags: [] },
  ...extra,
});
const ranges = (result: EdlIntent | string) =>
  typeof result === 'string' ? result : result.segments;

describe('trimIntent', () => {
  it('does move the start a second earlier, to the nearest word', () => {
    expect(ranges(trimIntent(intent(), words, window, { edge: 'start', by: -1 }))).toEqual([
      { from: 8, to: 20 },
      { from: 25, to: 40 },
    ]);
  });

  it('does move the end a second later, to the nearest word', () => {
    expect(ranges(trimIntent(intent(), words, window, { edge: 'end', by: 1 }))).toEqual([
      { from: 10, to: 20 },
      { from: 25, to: 42 },
    ]);
  });

  it('does move at least one word when the words are far apart', () => {
    const sparse = words.map((w, i) =>
      i >= 41 ? { ...w, start: w.start + 5, end: w.end + 5 } : w,
    );
    expect(ranges(trimIntent(intent(), sparse, window, { edge: 'end', by: 1 }))).toEqual([
      { from: 10, to: 20 },
      { from: 25, to: 41 },
    ]);
  });

  it('does stop at the edge of the moment’s window', () => {
    const atEdge = intent({ segments: [{ from: 5, to: 20 }] });
    expect(trimIntent(atEdge, words, window, { edge: 'start', by: -1 })).toBe(
      'the start can’t move earlier',
    );
  });

  it('does refuse a trim that would play the hook twice', () => {
    const hooked = intent({ hook: { from: 7, to: 8 } });
    expect(trimIntent(hooked, words, window, { edge: 'start', by: -1 })).toBe(
      'the hook plays once: the segments must not repeat its words',
    );
  });
});
