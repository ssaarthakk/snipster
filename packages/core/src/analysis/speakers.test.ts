import type { FaceTrack, Word } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { mapSpeakers } from './speakers.ts';

// Two speakers alternating every 2 s for 20 s; words cover the whole time.
function alternatingWords(): Word[] {
  return Array.from({ length: 40 }, (_, i) => ({
    index: i,
    text: 'w',
    start: i * 0.5,
    end: i * 0.5 + 0.5,
    confidence: 0.9,
    speaker: Math.floor(i / 4) % 2 === 0 ? 'A' : 'B',
  }));
}

const speakerAt = (t: number) => (Math.floor(t / 2) % 2 === 0 ? 'A' : 'B');

// Samples at 5 fps; the mouth moves (jawOpen alternates) only while `talksAs` is speaking.
function track(id: string, talksAs: string | null, shot = 0): FaceTrack {
  const samples = Array.from({ length: 100 }, (_, i) => {
    const t = i * 0.2;
    const talking = talksAs !== null && speakerAt(t) === talksAs;
    return {
      t,
      box: { x: 0.1, y: 0.1, w: 0.2, h: 0.3 },
      jawOpen: talking ? (i % 2 ? 0.5 : 0.05) : 0.05,
      smile: 0,
      surprise: 0,
    };
  });
  return { id, shot, samples };
}

describe('mapSpeakers', () => {
  it('maps each face to the speaker whose turns match its mouth movement', () => {
    const map = mapSpeakers(alternatingWords(), [track('t1', 'B'), track('t2', 'A')]);
    expect(map.tracks).toEqual([
      expect.objectContaining({ trackId: 't1', speaker: 'B' }),
      expect.objectContaining({ trackId: 't2', speaker: 'A' }),
    ]);
    expect(map.tracks.every((t) => t.confidence > 0.5)).toBe(true);
  });

  it('leaves a face that never moves its mouth unmapped', () => {
    const map = mapSpeakers(alternatingWords(), [track('still', null)]);
    expect(map.tracks[0]).toMatchObject({ speaker: null, confidence: 0 });
  });

  it('does not give the same speaker to two faces in one shot', () => {
    const map = mapSpeakers(alternatingWords(), [track('t1', 'A'), track('t2', 'A')]);
    const speakers = map.tracks.map((t) => t.speaker).filter((s) => s !== null);
    expect(speakers).toEqual(['A']);
  });

  it('maps a face with low confidence when only one speaker talks during its shot', () => {
    const onlyA = alternatingWords().map((w) => ({ ...w, speaker: 'A' }));
    const map = mapSpeakers(onlyA, [track('solo', 'A')]);
    expect(map.tracks[0]?.speaker).toBe('A');
    expect(map.tracks[0]?.confidence).toBeLessThan(0.5);
  });

  it('maps faces independently in different shots', () => {
    const map = mapSpeakers(alternatingWords(), [track('s0', 'A', 0), track('s1', 'A', 1)]);
    expect(map.tracks.map((t) => t.speaker)).toEqual(['A', 'A']);
  });
});
