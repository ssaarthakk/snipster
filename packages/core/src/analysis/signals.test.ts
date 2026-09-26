import type { Faces, Sentence, Transcript } from '@snipster/shared';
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

const noFaces: Faces = { fps: 5, tracks: [] };

describe('computeSignals', () => {
  it('computes words per second and speaker switches', () => {
    const signals = computeSignals(
      transcript(sentence(0, 0, 2, 'A', 6), sentence(1, 2, 4, 'A', 4), sentence(2, 4, 5, 'B', 3)),
      [],
      noFaces,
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
    const signals = computeSignals(transcript(sentence(0, 0, 2, 'A', 5)), loudness, noFaces);
    expect(signals.sentences[0]?.loudnessLufs).toBe(-22);
  });

  it('reports null loudness when a sentence has only silence', () => {
    const signals = computeSignals(
      transcript(sentence(0, 0, 2, 'A', 5)),
      [{ t: 1, lufs: -120 }],
      noFaces,
    );
    expect(signals.sentences[0]?.loudnessLufs).toBeNull();
  });

  it('takes the strongest smile and surprise of any face during the sentence', () => {
    const box = { x: 0, y: 0, w: 0.1, h: 0.1 };
    const faces: Faces = {
      fps: 5,
      tracks: [
        {
          id: 't1',
          shot: 0,
          samples: [
            { t: 0.5, box, jawOpen: 0, smile: 0.2, surprise: 0.7 },
            { t: 1.5, box, jawOpen: 0, smile: 0.9, surprise: 0.1 },
            { t: 5, box, jawOpen: 0, smile: 1, surprise: 1 },
          ],
        },
      ],
    };
    const signals = computeSignals(transcript(sentence(0, 0, 2, 'A', 5)), [], faces);
    expect(signals.sentences[0]).toMatchObject({ smile: 0.9, surprise: 0.7 });
  });
});
