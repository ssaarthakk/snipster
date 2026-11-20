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
    expect(lines[0]).toBe('[0] (0:05–0:09) SPEAKER_00: Nobody tells you this.');
  });

  it('marks sentences 6 LU above the episode median as loud', () => {
    expect(lines[1]).toContain('[LOUD]');
    expect(lines.filter((line) => line.includes('[LOUD]'))).toHaveLength(1);
  });

  it('tags laughter on the sentence it follows, and no visual cues (Phase 9: text and audio only)', () => {
    expect(lines[2]).toBe('[2] (0:13–0:15) SPEAKER_01: No way. [LAUGHTER 1.8s]');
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

describe('tagger with silence', () => {
  const silent = transcriptOf([
    [5, 9, 'SPEAKER_00', 'Watch this jump.'],
    [9, 15, '', ''],
    [15, 18, 'SPEAKER_00', 'Oh no!'],
    [18, 28, '', ''],
    [28, 38, '', ''],
    [38, 45, '', ''],
    [45, 47, 'SPEAKER_00', 'Again.'],
  ]);
  // Spoken lines by their mean, silent ones by their peak; the silent means are loud on purpose.
  const levels: [number, number | null][] = [
    [-20, null],
    [-10, -10],
    [-13.5, null],
    [-10, -10],
    [-10, -3],
    [-10, -10],
    [-20, null],
  ];
  const quiet: Signals = {
    sentences: levels.map(([mean, peakLufs], index) => ({ ...signal(index, mean), peakLufs })),
  };
  const sound = (label: string, start: number, end: number) => ({
    label,
    start,
    end,
    confidence: 0.5,
  });
  const silence = (chat = { rate: [] as number[] }) =>
    tagger({
      transcript: silent,
      signals: quiet,
      events: { events: [sound('laughter', 9.5, 11), sound('crash', 12, 14)] },
      clips: [],
      chat,
    });
  const lines = silence().full().split('\n');

  it('does give each silent sentence its own numbered no-speech line', () => {
    expect(lines).toHaveLength(7);
    expect(lines[5]).toBe('[5] (0:38–0:45) no speech');
  });

  it('does keep laughter on the sentence it follows when silence follows', () => {
    expect(lines[0]).toBe('[0] (0:05–0:09) SPEAKER_00: Watch this jump. [LAUGHTER 1.5s]');
  });

  it('does keep `just before` on the reaction and tag the crash on its silent line', () => {
    expect(lines[1]).toBe('[1] (0:09–0:15) no speech [LAUGHTER 1.5s] [CRASH 2.0s]');
    expect(lines[2]).toContain('Oh no! [LOUD] [CRASH 2.0s just before]');
  });

  it('does not count silence toward the loud median', () => {
    expect(lines.filter((line) => line.includes('[LOUD]'))).toEqual([
      '[2] (0:15–0:18) SPEAKER_00: Oh no! [LOUD] [CRASH 2.0s just before]',
      '[4] (0:28–0:38) no speech [LOUD]',
    ]);
  });

  it('does mark a silent sentence loud against the silence around it', () => {
    expect(lines[4]).toBe('[4] (0:28–0:38) no speech [LOUD]');
    expect(lines[3]).toBe('[3] (0:18–0:28) no speech');
  });

  // Ten minutes of chat at 1 message a second, with a burst of 6 a second at `atS`.
  const spikeAt = (atS: number) => {
    const rate = Array.from({ length: 600 }, () => 1);
    rate.fill(6, atS, atS + 10);
    return silence({ rate }).full().split('\n');
  };

  it('does tag chat on the spoken sentence when one is in the span', () => {
    expect(spikeAt(20)[2]).toContain('Oh no! [LOUD] [CRASH 2.0s just before] [CHAT ×6]');
  });

  it('does tag chat on the last silent sentence when nobody spoke in the span', () => {
    expect(spikeAt(40)[5]).toBe('[5] (0:38–0:45) no speech [CHAT ×6]');
  });

  it('does show a silent sentence’s tick range in the word view', () => {
    expect(silence().wordRange({ from: 1, to: 2 })).toBe(
      '[1] (0:09–0:15) no speech·{3–8} [LAUGHTER 1.5s] [CRASH 2.0s]\n' +
        '[2] (0:15–0:18) SPEAKER_00: Oh{9} no!{10} [LOUD] [CRASH 2.0s just before]',
    );
  });
});

describe('tagger with looks', () => {
  const look = (sentence: number, visible: boolean, payoffAt: number | null) => ({
    id: 'c01',
    sentence,
    seen: 'A car flips over a wall.',
    visible,
    payoffAt,
  });
  const lines = (...looks: ReturnType<typeof look>[]) =>
    tagger({ ...inputs, looks })
      .full()
      .split('\n');

  it('does show the look and its payoff word on its sentence', () => {
    expect(lines(look(3, true, 14))[3]).toBe(
      '[3] (0:25–0:28) SPEAKER_00: We did it anyway. [SEEN: A car flips over a wall. | payoff ·{14}] [LOW-CONF]',
    );
  });

  it('does say when the look saw nothing happen', () => {
    expect(lines(look(0, false, null))[0]).toBe(
      '[0] (0:05–0:09) SPEAKER_00: Nobody tells you this. [SEEN, nothing happens: A car flips over a wall.]',
    );
  });

  it('does show a look without a payoff word', () => {
    expect(lines(look(0, true, null))[0]).toContain('[SEEN: A car flips over a wall.]');
  });
});
