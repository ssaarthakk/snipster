import type { AudioEvents, Piece, RenderEdl } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { type LoudSentence, punchIns } from './beats.ts';

// A 40 s action Short: four 10 s stream pieces cut from source 100–140.
const piece = (srcStart: number, extra: Partial<Piece> = {}): Piece => ({
  input: 0,
  srcStart,
  srcEnd: srcStart + 10,
  layout: 'stream',
  crops: [
    { x: 454, y: 0, w: 1012, h: 1080 },
    { x: 0, y: 0, w: 400, h: 214 },
  ],
  zoom: 1,
  captionY: 1344,
  hookY: 150,
  ...extra,
});
const edl = (pieces = [100, 110, 120, 130].map((s) => piece(s))): RenderEdl => ({
  source: { width: 1920, height: 1080 },
  fps: 60,
  action: true,
  inputs: [{ srcStart: 100, srcEnd: 140 }],
  pieces,
  captions: [],
  hookText: null,
  narration: [],
  overlays: [],
  durationS: 40,
  thumbnailS: 1,
  meta: { title: 'T', description: '', hashtags: [] },
});
const event = (start: number, label = 'explosion', confidence = 0.8) => ({
  label,
  start,
  end: start + 1,
  confidence,
});
const punches = (
  events: AudioEvents['events'],
  loud: readonly LoudSentence[] = [],
  short = edl(),
) => punchIns(short, { events, loud }).pieces.map((p) => p.punch ?? []);

describe('punchIns', () => {
  it('does punch in on a game sound, in the time of the piece it lands in', () => {
    expect(punches([event(125)])).toEqual([[], [], [5], []]);
  });

  it('does ignore sounds that are not game sounds', () => {
    expect(punches([event(125, 'laughter')])).toEqual([[], [], [], []]);
  });

  it('does keep beats 18 s apart, the strongest first', () => {
    const events = [event(102, 'crash', 0.5), event(112, 'crash', 0.9), event(133, 'siren', 0.6)];
    expect(punches(events)).toEqual([[], [2], [], [3]]);
  });

  it('does carry a push that starts near a piece end into the next piece', () => {
    expect(punches([event(119)])).toEqual([[], [9], [-1], []]);
  });

  it('does use the loudest sentences when the Short has no game sound', () => {
    const loud = [-30, -30, -30, -20, -28].map((lufs, i) => ({
      start: 100 + 8 * i,
      end: 106 + 8 * i,
      lufs,
    }));
    expect(punches([], loud)).toEqual([[], [], [4], []]);
  });

  it('does not punch in when the loudness is flat', () => {
    const loud = [0, 1, 2].map((i) => ({ start: 100 + 10 * i, end: 105 + 10 * i, lufs: -25 }));
    expect(punches([], loud)).toEqual([[], [], [], []]);
  });

  it('does punch in on the game panel only', () => {
    const short = edl([piece(100), piece(110, { layout: 'fallback', crops: [] })]);
    expect(punches([event(109)], [], short)).toEqual([[9], []]);
  });

  it('does not let a game sound off the game panel keep out one on it', () => {
    const short = edl([piece(100), piece(110, { layout: 'fallback', crops: [] })]);
    const events = [event(105, 'crash', 0.5), event(114, 'crash', 0.9)];
    expect(punches(events, [], short)).toEqual([[5], []]);
  });
});
