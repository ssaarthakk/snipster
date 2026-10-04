import type { Faces } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { shiftFaces, shiftShots } from './merge.ts';

describe('shiftShots', () => {
  it('moves a section’s shots to source time and numbers them after the earlier sections', () => {
    const local = {
      shots: [
        { index: 0, start: 0, end: 12 },
        { index: 1, start: 12, end: 30 },
      ],
    };
    expect(shiftShots(local, 990, 4)).toEqual([
      { index: 4, start: 990, end: 1002 },
      { index: 5, start: 1002, end: 1020 },
    ]);
  });
});

describe('shiftFaces', () => {
  it('moves face samples to source time and points tracks at the renumbered shots', () => {
    const sample = {
      t: 1.5,
      box: { x: 0, y: 0, w: 0.1, h: 0.1 },
      jawOpen: 0,
      smile: 0,
      surprise: 0,
    };
    const local: Faces = { fps: 4, tracks: [{ id: 's1t0', shot: 1, samples: [sample] }] };
    expect(shiftFaces(local, { start: 990, firstShot: 4, section: 2 })).toEqual([
      { id: 'v2s1t0', shot: 5, samples: [{ ...sample, t: 991.5 }] },
    ]);
  });
});
