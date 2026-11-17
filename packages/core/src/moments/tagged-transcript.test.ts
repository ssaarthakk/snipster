import type { AudioEvents, Signals } from '@snipster/shared';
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

const signal = (index: number, loudnessLufs: number | null) => ({
  index,
  loudnessLufs,
  wordsPerSecond: 2,
  speakerSwitch: false,
});

const signals: Signals = {
  sentences: [signal(0, -20), signal(1, -13.5), signal(2, -20), signal(3, -20)],
};
const events: AudioEvents = {
  events: [
    { label: 'laughter', start: 15.5, end: 17.3, confidence: 0.6 },
    { label: 'cheering', start: 18, end: 22, confidence: 0.5 },
  ],
};
const inputs: TagInputs = { transcript, signals, events, clips: [], chat: { rate: [] } };

describe('tagger', () => {
  const lines = tagger(inputs).full().split('\n');

  it('numbers each sentence with its time and speaker', () => {
    expect(lines[1]).toBe('[0] (0:05–0:09) SPEAKER_00: Nobody tells you this.');
  });

  it('marks sentences 6 LU above the episode median as loud', () => {
    expect(lines[2]).toContain('[LOUD]');
    expect(lines.filter((line) => line.includes('[LOUD]'))).toHaveLength(1);
  });

  it('tags laughter on the sentence it follows, and no visual cues (Phase 9: text and audio only)', () => {
    expect(lines[3]).toBe('[2] (0:13–0:15) SPEAKER_01: No way. [LAUGHTER 1.8s]');
  });

  it('writes non-speech stretches of 3 s or more as their own lines', () => {
    expect(lines[0]).toBe('[—] (0:00–0:05) no speech');
    expect(lines[4]).toBe('[—] (0:15–0:25) no speech: laughter, cheering');
    expect(lines.at(-1)).toBe('[3] (0:25–0:28) SPEAKER_00: We did it anyway. [LOW-CONF]');
  });

  it('uses speaker names when known', () => {
    const named = tagger(inputs, new Map([['SPEAKER_01', 'Alex']]));
    expect(named.range({ from: 2, to: 2 })).toContain('Alex (SPEAKER_01): No way.');
  });

  it('renders only the requested range', () => {
    expect(tagger(inputs).range({ from: 1, to: 2 }).split('\n')).toHaveLength(2);
  });
});

describe('tagger with Twitch clips', () => {
  const clip = (offsetS: number, durationS: number, views: number) => ({
    offsetS,
    durationS,
    views,
    gameId: '32982',
  });
  const clipped = tagger({
    ...inputs,
    clips: [clip(8, 6, 52_000), clip(10, 2, 900), clip(26, 2, 12)],
  });

  it('tags each sentence a clip overlaps, summing clips and views', () => {
    expect(clipped.range({ from: 0, to: 0 })).toBe(
      '[0] (0:05–0:09) SPEAKER_00: Nobody tells you this. [CLIPPED ×1, 52K views]',
    );
    expect(clipped.range({ from: 1, to: 1 })).toContain('[CLIPPED ×2, 53K views]');
  });

  it('ignores clips below the VOD’s median views', () => {
    expect(clipped.range({ from: 3, to: 3 })).not.toContain('CLIPPED');
  });
});

describe('tagger with chat spikes', () => {
  // Ten minutes of chat at 1 message a second, with a burst of 6 a second at `atS`.
  const spikeAt = (atS: number) => {
    const rate = Array.from({ length: 600 }, () => 1);
    rate.fill(6, atS, atS + 10);
    return tagger({ ...inputs, chat: { rate } }).full();
  };

  it('does tag the last sentence in the 15 s before chat spiked', () => {
    expect(spikeAt(30)).toContain('We did it anyway. [CHAT ×6] [LOW-CONF]');
    expect(spikeAt(20)).toContain('No way. [LAUGHTER 1.8s] [CHAT ×6]');
  });

  it('does not tag a sentence when chat spiked over 15 s after it', () => {
    expect(spikeAt(50)).not.toContain('CHAT');
  });
});

describe('tagger with game sounds', () => {
  const event = (label: string, start: number, end: number) => ({
    label,
    start,
    end,
    confidence: 0.5,
  });
  const line = (...list: ReturnType<typeof event>[]) =>
    tagger({ ...inputs, events: { events: list } }).range({ from: 2, to: 3 });

  it('does tag a crash on the next sentence when it ends up to 3 s before it', () => {
    expect(line(event('crash', 21, 23.8))).toContain(
      'We did it anyway. [CRASH 2.8s just before] [LOW-CONF]',
    );
  });

  it('does tag a siren still sounding when the next sentence starts', () => {
    expect(line(event('siren', 23, 26))).toContain('anyway. [SIREN 3.0s just before]');
  });

  it('does keep laughter on the sentence it follows', () => {
    expect(line(event('laughter', 15.5, 17.3), event('laughter', 22, 24))).toBe(
      '[2] (0:13–0:15) SPEAKER_01: No way. [LAUGHTER 1.8s]\n' +
        '[—] (0:15–0:25) no speech: laughter\n' +
        '[3] (0:25–0:28) SPEAKER_00: We did it anyway. [LOW-CONF]',
    );
  });

  it('does tag a game sound on the sentence it follows when the next is over 3 s away', () => {
    expect(line(event('explosion', 15.2, 17))).toContain('No way. [EXPLOSION 1.8s]');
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
    expect(line).toBe('[2] (0:13–0:15) SPEAKER_01: No{10} way.{11} [LAUGHTER 1.8s]');
  });
});
