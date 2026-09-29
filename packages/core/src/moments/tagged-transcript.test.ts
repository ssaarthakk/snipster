import type { AudioEvents, Shots, Signals } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { transcriptOf } from '../test-transcript.ts';
import { clock, type TagInputs, tagger } from './tagged-transcript.ts';

const transcript = transcriptOf(
  [
    [5, 9, 'SPEAKER_00', 'Nobody tells you this.'],
    [9, 13, 'SPEAKER_00', 'The first ten investors said no.'],
    [13, 15, 'SPEAKER_01', 'No way.'],
    [25, 28, 'SPEAKER_00', 'We did it anyway.'],
  ],
  [3],
);

const signal = (index: number, loudnessLufs: number | null, smile = 0, surprise = 0) => ({
  index,
  loudnessLufs,
  wordsPerSecond: 2,
  speakerSwitch: false,
  smile,
  surprise,
});

const signals: Signals = {
  sentences: [signal(0, -20), signal(1, -13.5), signal(2, -20, 0.7, 0.2), signal(3, -20)],
};
const events: AudioEvents = {
  events: [
    { label: 'laughter', start: 15.5, end: 17.3, confidence: 0.6 },
    { label: 'cheering', start: 18, end: 22, confidence: 0.5 },
  ],
};
const shots: Shots = {
  shots: [
    { index: 0, start: 0, end: 18 },
    { index: 1, start: 18, end: 19 },
    { index: 2, start: 19, end: 20 },
    { index: 3, start: 20, end: 30 },
  ],
};
const inputs: TagInputs = { transcript, signals, events, shots };

describe('tagger', () => {
  const lines = tagger(inputs).full().split('\n');

  it('numbers each sentence with its time and speaker', () => {
    expect(lines[1]).toBe('[0] (0:05–0:09) SPEAKER_00: Nobody tells you this.');
  });

  it('marks sentences 6 LU above the episode median as loud', () => {
    expect(lines[2]).toContain('[LOUD]');
    expect(lines.filter((line) => line.includes('[LOUD]'))).toHaveLength(1);
  });

  it('tags laughter on the sentence it follows and a smile at 0.6 or more', () => {
    expect(lines[3]).toBe('[2] (0:13–0:15) SPEAKER_01: No way. [LAUGHTER 1.8s] [SMILE]');
  });

  it('writes non-speech stretches of 3 s or more as their own lines', () => {
    expect(lines[0]).toBe('[—] (0:00–0:05) no speech');
    expect(lines[4]).toBe('[—] (0:15–0:25) no speech: laughter, cheering, 3 cuts');
    expect(lines.at(-1)).toBe('[3] (0:25–0:28) SPEAKER_00: We did it anyway. [LOW-CONF]');
  });

  it('uses speaker names when known', () => {
    const named = tagger(inputs, new Map([['SPEAKER_01', 'Alex']]));
    expect(named.range({ from: 2, to: 2 })).toContain('Alex (SPEAKER_01): No way.');
  });

  it('renders only the requested range', () => {
    expect(tagger(inputs).range({ from: 1, to: 2 }).split('\n')).toHaveLength(2);
  });

  it('tags fast cutting inside a sentence', () => {
    const fast: Shots = {
      shots: [0, 9.5, 10, 10.5, 11].map((start, index) => ({ index, start, end: start + 0.5 })),
    };
    expect(tagger({ ...inputs, shots: fast }).range({ from: 1, to: 1 })).toContain('[FAST-CUTS]');
  });
});

describe('clock', () => {
  it('formats minutes and hours', () => {
    expect(clock(65.9)).toBe('1:05');
    expect(clock(3725)).toBe('1:02:05');
  });
});

describe('tagger word ranges', () => {
  it('gives every word its global index for word-level edits', () => {
    const line = tagger(inputs).wordRange({ from: 2, to: 2 });
    expect(line).toBe('[2] (0:13–0:15) SPEAKER_01: No{10} way.{11} [LAUGHTER 1.8s] [SMILE]');
  });
});
