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

describe('designSchema silent Shorts (17c)', () => {
  // w0–w9 spoken (0–4.9 s, w9 ends a sentence), then thirty 1 s ticks from 5 s.
  const tick = (index: number, start: number): Word => ({
    index,
    text: '',
    start,
    end: start + 1,
    confidence: 1,
    speaker: '',
    silent: true,
  });
  const gameplay: Word[] = [
    ...words.slice(0, 10),
    ...Array.from({ length: 30 }, (_, k) => tick(10 + k, 5 + k)),
  ];
  const options = ['He never saw the truck', 'POV: your first GTA 6 drive', 'Wait for the bridge'];
  const silentErrors = (words: readonly Word[], extra: object) => {
    const silent = { segments: [{ from: 0, to: 30 }], thumbnailWord: 20, ...extra };
    const result = designSchema(words, { from: 0, to: words.length - 1 }).safeParse(intent(silent));
    return result.success ? [] : result.error.issues.map((i) => i.message);
  };

  it('does require hook options when most of the Short is ticks', () => {
    expect(silentErrors(gameplay, {})).toEqual([
      'a Short with little speech needs hookOptions that say what is happening',
    ]);
    expect(silentErrors(gameplay, { hookOptions: options })).toEqual([]);
  });

  it('does not count a cut pause as silence', () => {
    // w0–w9, twenty ticks (5–25 s), then w30–w49 spoken from 25 s: the ticks are a pause, cut.
    const paused: Word[] = [
      ...gameplay.slice(0, 30),
      ...words.slice(30, 50).map((w, k) => ({ ...w, start: 25 + k * 0.5, end: 25.4 + k * 0.5 })),
    ];
    expect(silentErrors(paused, { segments: [{ from: 0, to: 49 }] })).toEqual([]);
  });

  it('does require hook options when ending ticks outweigh speech around a cut pause', () => {
    // ~15 s spoken around a 20 s cut pause, then fifteen ending ticks that play (35–50 s).
    const paused: Word[] = [
      ...gameplay.slice(0, 30),
      ...words.slice(30, 50).map((w, k) => ({ ...w, start: 25 + k * 0.5, end: 25.4 + k * 0.5 })),
      ...Array.from({ length: 15 }, (_, k) => tick(50 + k, 35 + k)),
    ];
    expect(silentErrors(paused, { segments: [{ from: 0, to: 64 }] })).toEqual([
      'a Short with little speech needs hookOptions that say what is happening',
    ]);
  });

  it('does accept a hook made of ticks', () => {
    const hook = { from: 33, to: 35 };
    expect(silentErrors(gameplay, { hook, hookOptions: options })).toEqual([]);
  });

  it('does accept a guess that freezes on a tick', () => {
    const guess = {
      format: 'guess',
      segments: [
        { from: 0, to: 20 },
        { from: 21, to: 30 },
      ],
      freezeAt: 20,
      hookOptions: options,
      narration: [{ at: 20, text: 'What does he hit first?' }],
    };
    expect(silentErrors(gameplay, guess)).toEqual([]);
  });
});
