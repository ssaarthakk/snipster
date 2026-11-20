import type { Sentence, Transcript } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { computeSignals } from './signals.ts';

const sentence = (
  index: number,
  start: number,
  end: number,
  speaker: string,
  words: number,
): Sentence => ({
  index,
  start,
  end,
  speaker,
  text: '',
  confidence: 0.9,
  lowConfidence: false,
  firstWord: index * 100,
  lastWord: index * 100 + words - 1,
});

const transcript = (...sentences: Sentence[]): Transcript => ({
  language: 'en',
  speakers: ['A', 'B'],
  words: [],
  sentences,
});

describe('computeSignals', () => {
  it('computes words per second and speaker switches', () => {
    const signals = computeSignals(
      transcript(sentence(0, 0, 2, 'A', 6), sentence(1, 2, 4, 'A', 4), sentence(2, 4, 5, 'B', 3)),
      [],
    );
    expect(signals.sentences.map((s) => [s.wordsPerSecond, s.speakerSwitch])).toEqual([
      [3, false],
      [2, false],
      [3, true],
    ]);
  });

  it('averages loudness inside the sentence and ignores silence', () => {
    const loudness = [
      { t: 0.5, lufs: -20 },
      { t: 1, lufs: -24 },
      { t: 1.5, lufs: -120 },
      { t: 3, lufs: -10 },
    ];
    const signals = computeSignals(transcript(sentence(0, 0, 2, 'A', 5)), loudness);
    expect(signals.sentences[0]?.loudnessLufs).toBe(-22);
  });

  it('does give each sentence its loudest 0.1 s sample', () => {
    const loudness = [
      { t: 0.5, lufs: -30 },
      { t: 1, lufs: -12.34 },
      { t: 3, lufs: -5 },
    ];
    const signals = computeSignals(transcript(sentence(0, 0, 2, 'A', 5)), loudness);
    expect(signals.sentences[0]?.peakLufs).toBe(-12.3);
  });

  it('reports null loudness when a sentence has only silence', () => {
    const signals = computeSignals(transcript(sentence(0, 0, 2, 'A', 5)), [{ t: 1, lufs: -120 }]);
    expect(signals.sentences[0]).toMatchObject({ loudnessLufs: null, peakLufs: null });
  });

  it('reads the audio and transcript only, no video (Phase 9)', () => {
    const signals = computeSignals(transcript(sentence(0, 0, 2, 'A', 5)), []);
    expect(Object.keys(signals.sentences[0] ?? {}).sort()).toEqual([
      'index',
      'loudnessLufs',
      'peakLufs',
      'speakerSwitch',
      'wordsPerSecond',
    ]);
  });
});
