import type { CompFile } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { compEdl, compOverlays, joinArgs, streamWords } from './compose.ts';

const clip = (n: number, extra: Partial<CompFile['clips'][number]> = {}) => ({
  file: `C:/jobs/j${n}/shorts/01.clean.mp4`,
  start: 1,
  end: 6,
  streamer: `Streamer ${n}`,
  url: `https://www.twitch.tv/videos/${n}`,
  label: `Slot ${n}`,
  caption: `caption ${n}`,
  narration: null,
  ...extra,
});

const ranking: CompFile = {
  kind: 'ranking',
  title: 'Ranking the craziest',
  meta: { title: 'T', description: '', hashtags: ['#shorts'] },
  clips: [1, 2, 3, 4, 5].map((n) => clip(n)),
};

const line = (text: string, durationS: number) => ({
  text,
  file: `n/${text}.flac`,
  durationS,
  words: [],
});

describe('compOverlays', () => {
  it('does fill a ranking’s list from 5 up, each slot as its clip starts', () => {
    const slots = compOverlays(ranking).filter((o) => o.style === 'Slot');
    // #5 plays first: its slot is filled from 0; #4's shows "4." until 5 s.
    expect(slots.filter((o) => o.text.startsWith('5'))).toEqual([
      expect.objectContaining({ start: 0, end: 25, text: '5. Slot 1', y: 330 + 4 * 84 }),
    ]);
    expect(
      slots.filter((o) => o.text.startsWith('4')).map((o) => [o.text, o.start, o.end]),
    ).toEqual([
      ['4.', 0, 5],
      ['4. Slot 2', 5, 25],
    ]);
  });

  it('does show each montage clip’s streamer and reaction box, and no list', () => {
    const overlays = compOverlays({
      ...ranking,
      kind: 'montage',
      clips: ranking.clips.slice(0, 4),
    });
    expect(overlays.filter((o) => o.style === 'Slot')).toEqual([]);
    expect(overlays.filter((o) => o.style === 'Name').map((o) => [o.text, o.start])).toEqual([
      ['Streamer 1', 0],
      ['Streamer 2', 5],
      ['Streamer 3', 10],
      ['Streamer 4', 15],
    ]);
    expect(overlays.filter((o) => o.style === 'Box')).toHaveLength(4);
  });
});

describe('compEdl', () => {
  it('does play the joined clips in order, one full-frame piece each', () => {
    const edl = compEdl(ranking, []);
    expect(edl.durationS).toBe(25);
    expect(edl.pieces.map((p) => [p.srcStart, p.srcEnd])).toEqual([
      [0, 5],
      [5, 10],
      [10, 15],
      [15, 20],
      [20, 25],
    ]);
    expect(edl.pieces[0]?.crops).toEqual([{ x: 0, y: 0, w: 1080, h: 1920 }]);
    expect(edl.thumbnailS).toBe(22.5);
  });

  it('does start each clip’s line as it starts, waiting for a long line before', () => {
    const narrated = {
      ...ranking,
      clips: ranking.clips.map((c, i) => ({ ...c, narration: i < 2 ? `line ${i}` : null })),
    };
    const edl = compEdl(narrated, [line('line 0', 6), line('line 1', 2)]);
    expect(edl.narration.map((v) => v.start)).toEqual([0.15, 6.3]);
  });
});

describe('joinArgs', () => {
  it('does cut each clip from its clean copy and join picture and sound', () => {
    const args = joinArgs(ranking);
    expect(args.slice(4, 10)).toEqual([
      '-ss',
      '1.000',
      '-t',
      '5.000',
      '-i',
      'C:/jobs/j1/shorts/01.clean.mp4',
    ]);
    expect(args.join(' ')).toContain('[v4][a4]concat=n=5:v=1:a=1[v][a]');
    expect(args.slice(-5)).toEqual(['-map', '[a]', '-c:a', 'pcm_s16le', 'audio_48k.wav']);
  });
});

describe('streamWords', () => {
  it('does keep the streamer’s words and leave out the narrator’s', () => {
    const edl = compEdl(ranking, []);
    const captions = [
      { text: 'Narrated', start: 0.2, end: 0.6, lineStart: true },
      { text: 'Oh', start: 2, end: 2.3, lineStart: true },
    ];
    const narration = [{ file: 'n.flac', start: 0.15, durationS: 1 }];
    expect(streamWords({ ...edl, captions, narration })).toEqual([
      { text: 'Oh', start: 2, end: 2.3 },
    ]);
  });
});
