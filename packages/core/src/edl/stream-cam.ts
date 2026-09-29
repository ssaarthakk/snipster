// Stream layout detection: a streamer's facecam over gameplay or content (product-plan §9).
import type { Box, Faces, Shots } from '@snipster/shared';
import { median, medianBox, type Norm } from './reframe.ts';

// Stream layout: a small face (< 4% of the frame) near an edge, in the same place, in most of
// the video. That is a facecam over gameplay or content, not a person in the scene.
const CAM_MAX_AREA = 0.04;
const CAM_MIN_COVERAGE = 0.6;
const CAM_MAX_DRIFT = 0.05;
const CAM_EXPAND = 1.3;

const nearEdge = (b: Norm) => {
  const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
  return cx < 0.3 || cx > 0.7 || cy < 0.3 || cy > 0.7;
};

export function detectStreamCam(
  faces: Faces,
  shots: Shots,
  width: number,
  height: number,
): Box | null {
  const total = shots.shots.reduce((sum, s) => sum + s.end - s.start, 0);
  const found = shots.shots.flatMap((shot) => {
    const box = faces.tracks
      .filter((t) => t.shot === shot.index)
      .flatMap((t) => medianBox(t, shot.start, shot.end) ?? [])
      .find((b) => b.w * b.h < CAM_MAX_AREA && nearEdge(b));
    return box ? [{ box, seconds: shot.end - shot.start }] : [];
  });
  const covered = found.reduce((sum, f) => sum + f.seconds, 0);
  if (!total || covered / total < CAM_MIN_COVERAGE) {
    return null;
  }
  const pick = (k: keyof Norm) => median(found.map((f) => f.box[k]));
  const cam = { x: pick('x'), y: pick('y'), w: pick('w'), h: pick('h') };
  const steady = found.filter(
    (f) => Math.abs(f.box.x - cam.x) < CAM_MAX_DRIFT && Math.abs(f.box.y - cam.y) < CAM_MAX_DRIFT,
  );
  if (steady.length < found.length * 0.8) {
    return null;
  }
  const [w, h] = [cam.w * CAM_EXPAND * width, cam.h * CAM_EXPAND * height];
  const x = Math.max(0, (cam.x + cam.w / 2) * width - w / 2);
  const y = Math.max(0, (cam.y + cam.h / 2) * height - h / 2);
  return { x, y, w: Math.min(w, width - x), h: Math.min(h, height - y) };
}
