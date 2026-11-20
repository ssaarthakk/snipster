import { describe, expect, it } from 'vitest';
import { designSchema } from './edl.ts';
import type { Word } from './transcript.ts';

// Word i spans [0.5 i, 0.5 i + 0.4]; a sentence ends every 10 words.
const words: Word[] = Array.from({ length: 100 }, (_, i) => ({
  index: i,
  text: i % 10 === 9 ? `w${i}.` : `w${i}`,
  start: i * 0.5,
  end: i * 0.5 + 0.4,
  confidence: 0.9,
  speaker: 'A',
}));

const intent = (extra: object) => ({
  skip: null,
  hook: null,
  segments: [{ from: 10, to: 49 }],
  format: 'single',
  freezeAt: null,
  hookOptions: [],
  hookText: null,
  keepPauses: [],
  meta: { title: 'T', description: '', hashtags: [] },
  thumbnailWord: 20,
  narration: [{ at: 'start', text: 'He had no idea.' }],
  why: '',
  ...extra,
});

const errorsOf = (extra: object) => {
  const result = designSchema(words, { from: 0, to: 99 }).safeParse(intent(extra));
  return result.success ? [] : result.error.issues.map((i) => i.message);
};

const twoParts = [
  { from: 10, to: 29 },
  { from: 30, to: 49 },
];

describe('designSchema formats (16d)', () => {
  it('does take a reveal whose tease plays again in a segment', () => {
    expect(errorsOf({ format: 'reveal', hook: { from: 40, to: 44 } })).toEqual([]);
  });

  it('does refuse a reveal without a replayed tease, and a single that repeats its hook', () => {
    expect(errorsOf({ format: 'reveal' })).toEqual([
      'a reveal needs a hook: the payoff words, which a segment plays again',
    ]);
    expect(errorsOf({ hook: { from: 40, to: 44 } })).toEqual([
      'the hook plays once: the segments must not repeat its words',
    ]);
  });

  it('does freeze a guess only on the last word of a segment before the last', () => {
    expect(errorsOf({ format: 'guess', segments: twoParts, freezeAt: 29 })).toEqual([]);
    const message = 'a guess freezes on the last word of a segment before the last: set freezeAt';
    expect(errorsOf({ format: 'guess', segments: twoParts, freezeAt: 49 })).toEqual([message]);
    expect(errorsOf({ freezeAt: 29, segments: twoParts })).toEqual([
      'freezeAt is for a guess only: set it to null',
    ]);
  });
});

describe('designSchema endings with ticks (17a)', () => {
  // w0–w48 as above (w48 has no full stop), then ten 1 s ticks from 24.4 s.
  const quiet: Word[] = [
    ...words.slice(0, 49),
    ...Array.from({ length: 10 }, (_, k) => ({
      index: 49 + k,
      text: '',
      start: 24.4 + k,
      end: 25.4 + k,
      confidence: 1,
      speaker: '',
      silent: true as const,
    })),
  ];
  const quietErrors = (extra: object) => {
    const result = designSchema(quiet, { from: 0, to: 58 }).safeParse(intent(extra));
    return result.success ? [] : result.error.issues.map((i) => i.message);
  };

  it('does accept an ending on the word before a tick', () => {
    expect(quietErrors({ segments: [{ from: 10, to: 48 }] })).toEqual([]);
  });

  it('does accept an ending on a tick', () => {
    expect(quietErrors({ segments: [{ from: 10, to: 52 }] })).toEqual([]);
  });
});
