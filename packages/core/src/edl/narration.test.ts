import type { EdlIntent, NarrationLine, SpokenLine, Word } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { type CompileInput, compileIntent } from './compile.ts';

// Word i spans [0.5 i, 0.5 i + 0.4], except that the speaker pauses 3 s after word 29.
const words: Word[] = Array.from({ length: 60 }, (_, i) => {
  const start = i * 0.5 + (i >= 30 ? 3 : 0);
  const text = i % 10 === 9 ? `w${i}.` : `w${i}`;
  return { index: i, text, start, end: start + 0.4, confidence: 0.9, speaker: 'A' };
});

// A spoken clip of `durationS` with two words.
const clip = (text: string, durationS: number): SpokenLine => ({
  text,
  file: `narration/${text.length}.flac`,
  durationS,
  words: [
    { text: 'Narrated', start: 0, end: durationS / 2 },
    { text: 'line.', start: durationS / 2, end: durationS },
  ],
});

function compile(lines: NarrationLine[], spoken: SpokenLine[]) {
  const intent: EdlIntent = {
    hook: null,
    segments: [{ from: 10, to: 49 }],
    hookOptions: [],
    format: 'single' as const,
    freezeAt: null,
    hookText: null,
    skip: null,
    keepPauses: [],
    meta: { title: 'T', description: '', hashtags: [] },
    thumbnailWord: 20,
    narration: lines,
    why: '',
  };
  const input: CompileInput = {
    intent,
    words,
    events: [],
    shots: { shots: [{ index: 0, start: 0, end: 60 }] },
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
    narration: spoken,
    sourceS: 60,
  };
  return compileIntent(input);
}

const captionOf = (edl: ReturnType<typeof compile>, text: string) =>
  edl.captions.find((c) => c.text === text);

describe('narration placement', () => {
  it('opens on a start line, over footage before the first word', () => {
    const short = compile([{ at: 'start', text: 'Setup' }], [clip('Setup', 2)]);
    expect(short.narration).toEqual([{ file: 'narration/5.flac', start: 0, durationS: 2 }]);
    expect(short.captions[0]).toMatchObject({ text: 'Narrated', start: 0, lineStart: true });
    expect(captionOf(short, 'w10')?.start).toBeGreaterThanOrEqual(2.15);
    expect(captionOf(short, 'w10')?.lineStart).toBe(true);
  });

  it('plays a word line in the pause after its word, before the stream goes on', () => {
    const short = compile([{ at: 29, text: 'Beat' }], [clip('Beat', 1.5)]);
    const [voice] = short.narration;
    const w29 = captionOf(short, 'w29.');
    expect(voice?.start).toBeCloseTo((w29?.end ?? 0) + 0.15, 2);
    expect(captionOf(short, 'w30')?.start).toBeGreaterThanOrEqual((voice?.start ?? 0) + 1.5);
  });

  it('cuts the rest of a long pause after a word line', () => {
    const plain = compile([], []);
    const narrated = compile([{ at: 29, text: 'Beat' }], [clip('Beat', 1.5)]);
    // Without the line the 3.1 s pause keeps 0.1 s of padding; with it, 1.65 s and the padding.
    const kept = narrated.durationS - plain.durationS;
    expect(kept).toBeGreaterThan(1.5);
    expect(kept).toBeLessThan(1.7);
  });

  it('adds a tail for an end line after the last word', () => {
    const short = compile([{ at: 'end', text: 'Payoff' }], [clip('Payoff', 1)]);
    const [voice] = short.narration;
    expect(voice?.start).toBeGreaterThan(captionOf(short, 'w49.')?.end ?? 99);
    expect(short.durationS).toBeGreaterThanOrEqual((voice?.start ?? 0) + 1);
  });

  it('replaces the stream captions a line covers', () => {
    // 3.5 s does not fit the 3 s pause: the line runs over w30 and w31.
    const short = compile([{ at: 29, text: 'Long' }], [clip('Long', 3.5)]);
    expect(captionOf(short, 'w30')).toBeUndefined();
    expect(captionOf(short, 'w31')).toBeUndefined();
    expect(captionOf(short, 'w32')).toMatchObject({ lineStart: true });
  });

  it('waits for the line before when two would overlap', () => {
    const short = compile(
      [
        { at: 29, text: 'Long' },
        { at: 30, text: 'Next' },
      ],
      [clip('Long', 3.5), clip('Next', 1)],
    );
    const [first, second] = short.narration;
    expect(second?.start).toBeCloseTo((first?.start ?? 0) + 3.5 + 0.15, 2);
  });

  it('drops a line that would run past the end', () => {
    const short = compile([{ at: 48, text: 'Late' }], [clip('Late', 3)]);
    expect(short.narration).toEqual([]);
  });

  it('leaves out a line that was never spoken', () => {
    const short = compile([{ at: 'start', text: 'Rewritten by a fix' }], [clip('Setup', 2)]);
    expect(short.narration).toEqual([]);
    expect(short.captions[0]?.text).toBe('w10');
  });
});
