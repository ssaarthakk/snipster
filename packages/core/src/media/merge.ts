// Scene cuts and faces found in one downloaded section, moved to source time (Phase 9). Shots are
// numbered after the earlier sections' shots, so face tracks still point at the right shot. Pure.
import type { Faces, FaceTrack, Shots } from '@snipster/shared';
import { ms } from './sections.ts';

export function shiftShots(local: Shots, start: number, firstIndex: number): Shots['shots'] {
  return local.shots.map((shot) => ({
    index: firstIndex + shot.index,
    start: ms(start + shot.start),
    end: ms(start + shot.end),
  }));
}

type Place = { readonly start: number; readonly firstShot: number; readonly section: number };

export function shiftFaces(local: Faces, { start, firstShot, section }: Place): FaceTrack[] {
  return local.tracks.map((track) => ({
    id: `v${section}${track.id}`,
    shot: firstShot + track.shot,
    samples: track.samples.map((sample) => ({ ...sample, t: ms(start + sample.t) })),
  }));
}
