// The streamer's facecam during one piece (product-plan §9). Streamers move their cam between
// scenes (one corner in a game, another on the desktop, none in some scenes), so one box per
// channel is not enough: the cam is the tiny face the edge-tile scan finds near this piece. Pure;
// face boxes are normalized (0..1), the cam box leaves in source pixels (`fitCrop` keeps the crop
// inside the frame).
import type { Box, CamScan } from '@snipster/shared';

export type Norm = { x: number; y: number; w: number; h: number };

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

export function medianBox(boxes: readonly Norm[]): Norm {
  const pick = (k: keyof Norm) => median(boxes.map((b) => b[k]));
  return { x: pick('x'), y: pick('y'), w: pick('w'), h: pick('h') };
}

// The stream layout's cam panel is 1080×768.
export const STREAM_CAM_ASPECT = 1080 / 768;
// Pieces can be 1.2 s short; samples this far around them count too.
const WINDOW_S = 1;
const MIN_SAMPLES = 2;
// A facecam face is tiny (0.5–0.9% of the frame on the eval streams) and near an edge. A podcast
// guest in a wide shot is 3% or more; a face in a watched video sits in the middle or is large.
const CAM_MAX_AREA = 0.01;
// It must be in at least this share of the samples, and stay in place.
const MIN_SHARE = 0.5;
const MAX_DRIFT = 0.05;
// The cam panel is about three face heights tall, with the face a little above the middle.
const PANEL_FACE_HEIGHTS = 3;
const PANEL_FACE_Y = 0.45;

const center = (b: Norm) => [b.x + b.w / 2, b.y + b.h / 2] as const;
const isCamFace = (b: Norm) => {
  const [cx, cy] = center(b);
  return b.w * b.h < CAM_MAX_AREA && (cx < 0.3 || cx > 0.7 || cy < 0.3 || cy > 0.7);
};
const near = (a: Norm, b: Norm) =>
  Math.abs(a.x - b.x) < MAX_DRIFT && Math.abs(a.y - b.y) < MAX_DRIFT;

// Each sample's face at a place (overlapping tiles can find the same face twice: keep one).
const facesAt = (samples: CamScan['samples'], place: Norm) =>
  samples.flatMap((s) => s.boxes.find((b) => isCamFace(b) && near(b, place)) ?? []);

// The face that stays in one place through most of the piece's samples, or null. A game character
// can be tiny and near an edge too, but it comes and goes: the place seen in the most samples wins,
// and on a tie the one seen through more of the Short (a facecam stays the whole time).
function steadyFace(inPiece: CamScan['samples'], all: CamScan['samples']): Norm | null {
  const ranked = inPiece
    .flatMap((s) => s.boxes.filter(isCamFace))
    .map((place) => ({ here: facesAt(inPiece, place), overall: facesAt(all, place).length }))
    .sort((a, b) => b.here.length - a.here.length || b.overall - a.overall);
  const best = ranked[0]?.here ?? [];
  return best.length >= Math.max(MIN_SAMPLES, inPiece.length * MIN_SHARE) ? medianBox(best) : null;
}

export function camFor(
  samples: CamScan['samples'],
  piece: { readonly srcStart: number; readonly srcEnd: number },
  saved: Box | null,
  size: { readonly width: number; readonly height: number },
): Box | null {
  const inPiece = samples.filter(
    (s) => s.t >= piece.srcStart - WINDOW_S && s.t <= piece.srcEnd + WINDOW_S,
  );
  const face = steadyFace(inPiece, samples);
  if (!face) {
    return null;
  }
  const [cx, cy] = center(face);
  const [px, py] = [cx * size.width, cy * size.height];
  // The box the channel's owner drew, when the cam is still there.
  if (
    saved &&
    px >= saved.x &&
    px <= saved.x + saved.w &&
    py >= saved.y &&
    py <= saved.y + saved.h
  ) {
    return saved;
  }
  const h = face.h * size.height * PANEL_FACE_HEIGHTS;
  const w = h * STREAM_CAM_ASPECT;
  return { x: px - w / 2, y: py - h * PANEL_FACE_Y, w, h };
}
