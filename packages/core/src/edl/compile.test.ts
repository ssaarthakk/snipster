import type { EdlIntent, Word } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { EdlError } from '../errors.ts';
import { type CompileInput, compileIntent } from './compile.ts';

// 100 words, 0.4 s each with 0.1 s gaps (fluent speech, 0.5 s per word); a sentence ends every
// 10 words. Word i spans [0.5 i, 0.5 i + 0.4].
const words: Word[] = Array.from({ length: 100 }, (_, i) => ({
  index: i,
  text: i % 10 === 9 ? `w${i}.` : `w${i}`,
  start: i * 0.5,
  end: i * 0.5 + 0.4,
  confidence: 0.9,
  speaker: 'A',
}));

const intent = (overrides: Partial<EdlIntent> = {}): EdlIntent => ({
  hook: null,
  segments: [{ from: 10, to: 49 }],
  hookOptions: [],
  format: 'single' as const,
  freezeAt: null,
  hookText: 'He said what?',
  skip: null,
  keepPauses: [],
  meta: { title: 'T', description: '', hashtags: [] },
  thumbnailWord: 20,
  narration: [],
  why: '',
  ...overrides,
});

const input = (i: EdlIntent, cuts: number[] = []): CompileInput => ({
  intent: i,
  words,
  events: [],
  shots: {
    shots: [0, ...cuts].map((start, index, all) => ({ index, start, end: all[index + 1] ?? 50 })),
  },
  frame: {
    width: 1920,
    height: 1080,
    fps: 30,
    faces: { fps: 2, tracks: [] },
    speakers: { tracks: [] },
    streamCam: null,
    streamAvatar: false,
    camSamples: [],
  },
  narration: [],
  sourceS: 60,
});

describe('compileIntent', () => {
  it('ends at the end of the source when the last word is in its last second', () => {
    const edl = compileIntent({
      ...input(intent({ segments: [{ from: 60, to: 99 }] })),
      sourceS: 50,
    });
    expect(edl.inputs[0]?.srcEnd).toBeLessThanOrEqual(50);
    expect(edl.inputs[0]?.srcEnd).toBeGreaterThan(49.9);
    expect(edl.durationS).toBeCloseTo(
      edl.pieces.reduce((s, p) => s + p.srcEnd - p.srcStart, 0),
      3,
    );
  });

  it('plays the hook first, then the body, each from its own input', () => {
    const edl = compileIntent(input(intent({ hook: { from: 60, to: 64 } })));
    expect(edl.inputs.map((i) => Math.round(i.srcStart))).toEqual([30, 5]);
    expect(edl.captions[0]?.text).toBe('w60');
    expect(edl.captions[5]?.text).toBe('w10');
  });

  it('times captions on the output timeline and starts lines at sentence ends', () => {
    const edl = compileIntent(input(intent()));
    expect(edl.captions[0]).toMatchObject({ text: 'w10', lineStart: true });
    expect(edl.captions[0]?.start).toBeCloseTo(0.05, 1);
    const afterSentence = edl.captions.find((c) => c.text === 'w20');
    expect(afterSentence?.lineStart).toBe(true);
    expect(edl.captions.find((c) => c.text === 'w21')?.lineStart).toBe(false);
  });

  it('splits pieces at camera cuts and every 4 s, alternating a punch-in within one shot', () => {
    const edl = compileIntent(input(intent(), [15]));
    expect(edl.pieces.every((p) => p.srcEnd - p.srcStart <= 4.01)).toBe(true);
    const atCut = edl.pieces.findIndex((p) => Math.abs(p.srcStart - 15) < 0.01);
    expect(edl.pieces[atCut]?.zoom).toBe(1);
    expect(edl.pieces.map((p) => p.zoom).slice(0, 3)).toEqual([1, 1.1, 1]);
  });

  it('does not alternate the punch-in in an action Short', () => {
    const action = input(intent());
    const edl = compileIntent({ ...action, frame: { ...action.frame, gameFirst: true } });
    expect(edl.action).toBe(true);
    expect(edl.pieces.every((p) => p.zoom === 1)).toBe(true);
  });

  it('does render at 60 fps and cut on its frames when the source is 60 fps', () => {
    const sixty = input(intent());
    const edl = compileIntent({ ...sixty, frame: { ...sixty.frame, fps: 60 } });
    expect(edl.fps).toBe(60);
    // w10 starts at 5.0 s; the 0.05 s pad lands on 60 fps frame 297, between two 30 fps frames.
    expect(edl.inputs[0]?.srcStart).toBeCloseTo(297 / 60, 6);
  });

  it('does render at 30 fps when the source is 30 fps', () => {
    expect(compileIntent(input(intent())).fps).toBe(30);
  });

  it('finds the thumbnail on the output timeline', () => {
    expect(compileIntent(input(intent())).thumbnailS).toBeCloseTo(5.05, 1);
  });

  it('shows no caption for words the transcription is unsure about', () => {
    const unsure = words.map((w) => (w.index === 12 ? { ...w, confidence: 0.2 } : w));
    const edl = compileIntent({ ...input(intent()), words: unsure });
    expect(edl.captions.map((c) => c.text)).not.toContain('w12');
    expect(edl.captions.map((c) => c.text)).toContain('w13');
  });

  it('rejects an edit that ends up shorter than 12 s', () => {
    expect(() => compileIntent(input(intent({ segments: [{ from: 10, to: 30 }] })))).toThrow(
      EdlError,
    );
  });

  it('drops a range that was only filler and keeps inputs numbered from 0', () => {
    const filler = words.map((w) => (w.index === 70 ? { ...w, text: 'um' } : w));
    const spaced = filler.map((w) =>
      w.index > 70 ? { ...w, start: w.start + 1, end: w.end + 1 } : w,
    );
    const edl = compileIntent({
      ...input(intent({ hook: { from: 70, to: 70 } })),
      words: spaced.map((w, i) => (i === 70 ? { ...w, start: 34.8 } : w)),
    });
    expect(edl.inputs).toHaveLength(1);
    expect(edl.pieces.every((p) => p.input === 0)).toBe(true);
  });
});

describe('compileIntent formats (16d)', () => {
  it('does blur a reveal’s tease and nothing after it', () => {
    const edl = compileIntent(
      input(intent({ format: 'reveal', hook: { from: 40, to: 44 }, thumbnailWord: 42 })),
    );
    expect(edl.pieces.filter((p) => p.blur).map((p) => p.input)).toEqual([0]);
    // The thumbnail word is in the payoff: shown clear, after the tease.
    expect(edl.thumbnailS).toBeGreaterThan(3);
    // No captions over the tease: they would spell out the payoff.
    expect(edl.captions[0]?.text).toBe('w10');
  });

  it('does hold a guess’s frame after the setup for its narration line, then play the payoff', () => {
    const guess = intent({
      format: 'guess',
      segments: [
        { from: 10, to: 29 },
        { from: 30, to: 49 },
      ],
      freezeAt: 29,
      narration: [{ at: 29, text: 'Does he make it?' }],
    });
    const spoken = { text: 'Does he make it?', file: 'narration/a.flac', durationS: 2, words: [] };
    const single = compileIntent(input({ ...guess, format: 'single', freezeAt: null }));
    const edl = compileIntent({ ...input(guess), narration: [spoken] });
    const frozen = edl.pieces.filter((p) => p.freezeS);
    // The line (2 s) and 0.6 s, on the 30 fps grid.
    expect(frozen.map((p) => p.freezeS)).toEqual([78 / 30]);
    expect(edl.durationS).toBeCloseTo(single.durationS + 78 / 30, 3);
    const w30At = (e: typeof edl) => e.captions.find((c) => c.text === 'w30')?.start ?? 0;
    expect(w30At(edl) - w30At(single)).toBeCloseTo(78 / 30, 3);
    expect(edl.narration[0]?.start).toBeLessThan(w30At(edl));
  });

  it('does hold a guess 1.5 s without a narration line', () => {
    const guess = intent({
      format: 'guess',
      segments: [
        { from: 10, to: 29 },
        { from: 30, to: 49 },
      ],
      freezeAt: 29,
    });
    expect(compileIntent(input(guess)).pieces.map((p) => p.freezeS ?? 0)).toContain(1.5);
  });
});

describe('compileIntent with ticks (17a)', () => {
  // w0–w49 as above (w49 ends at 24.9 s), then five 1 s ticks: indices 50–54.
  const quiet: Word[] = [
    ...words.slice(0, 50),
    ...Array.from({ length: 5 }, (_, k) => ({
      index: 50 + k,
      text: '',
      start: 24.9 + k,
      end: 25.9 + k,
      confidence: 1,
      speaker: '',
      silent: true as const,
    })),
  ];
  const compileQuiet = (overrides: Partial<EdlIntent>) =>
    compileIntent({ ...input(intent(overrides)), words: quiet });

  it('does hold the ending 0.4 s when a tick follows the last word', () => {
    expect(compileQuiet({}).inputs[0]?.srcEnd).toBeCloseTo(25.3, 6);
  });

  it('does caption no tick', () => {
    const edl = compileQuiet({ segments: [{ from: 10, to: 54 }] });
    expect(edl.captions).toHaveLength(40);
    expect(edl.captions.at(-1)?.text).toBe('w49.');
  });

  it('does place the thumbnail on a tick', () => {
    const edl = compileQuiet({ segments: [{ from: 10, to: 54 }], thumbnailWord: 52 });
    expect(edl.thumbnailS).toBeCloseTo(26.9 - (edl.inputs[0]?.srcStart ?? 0), 6);
  });
});
