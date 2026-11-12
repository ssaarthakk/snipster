// Where the action is in a game panel (13i, ported from openshorts' `wide_action_centre`). Pure.
// Frames are small grey frames of one piece; the crop-wide window of columns that changed most
// between frames is the action. A still HUD or minimap never changes, so it never counts.
// ponytail: a camera pan moves every column alike and can't be told from action; the gain rule
// then keeps the base. Optical flow would separate them if pans turn out to mislead the crop.
import type { Box } from '@snipster/shared';

export type Size = { readonly width: number; readonly height: number };
// In grey-frame pixels: the crop's width, its centre without motion (the director's action, else
// the panel's centre), and the cam box, whose own motion is ignored.
type View = { readonly cropW: number; readonly baseX: number; readonly mask: Box | null };

// Grey levels of difference ignored (compression noise).
const NOISE = 16;
// The crop leaves its base only when a window has this much more motion.
const MIN_GAIN = 0.1;
// Frame diffs on each side summed for one frame's centre (±0.5 s at 10 fps).
const WINDOW = 5;

function columnMotion(prev: Uint8Array, cur: Uint8Array, size: Size, mask: Box | null) {
  const motion = new Float64Array(size.width);
  for (let y = 0; y < size.height; y++) {
    const masked = mask !== null && y >= mask.y && y < mask.y + mask.h;
    for (let x = 0; x < size.width; x++) {
      if (masked && x >= mask.x && x < mask.x + mask.w) {
        continue;
      }
      const i = y * size.width + x;
      const d = Math.abs((cur[i] ?? 0) - (prev[i] ?? 0));
      if (d > NOISE) {
        motion[x] = (motion[x] ?? 0) + d;
      }
    }
  }
  return motion;
}

// The centre of the crop-wide window with the most motion, or the base unless it gains enough.
// Ties go to the window nearest the base, so equal motion everywhere keeps the crop still.
function bestCentre(profile: Float64Array, { cropW, baseX }: View): number {
  const w = Math.min(Math.round(cropW), profile.length);
  const prefix = [0];
  for (const m of profile) {
    prefix.push((prefix.at(-1) ?? 0) + m);
  }
  const windowMotion = (x0: number) => (prefix[x0 + w] ?? 0) - (prefix[x0] ?? 0);
  const baseX0 = Math.min(Math.max(0, Math.round(baseX - w / 2)), profile.length - w);
  let best = baseX0;
  for (let x0 = 0; x0 <= profile.length - w; x0++) {
    const gain = windowMotion(x0) - windowMotion(best);
    if (gain > 0 || (gain === 0 && Math.abs(x0 - baseX0) < Math.abs(best - baseX0))) {
      best = x0;
    }
  }
  const base = windowMotion(baseX0);
  return windowMotion(best) > base * (1 + MIN_GAIN) ? best + w / 2 : baseX;
}

// One centre per frame (grey px), from the frame diffs around it.
export function actionCentres(frames: readonly Uint8Array[], size: Size, view: View): number[] {
  const diffs = frames
    .slice(1)
    .map((cur, i) => columnMotion(frames[i] ?? cur, cur, size, view.mask));
  return frames.map((_, i) => {
    const near = diffs.slice(Math.max(0, i - WINDOW), i + WINDOW);
    if (near.length === 0) {
      return view.baseX;
    }
    const summed = new Float64Array(size.width);
    for (const diff of near) {
      diff.forEach((m, x) => {
        summed[x] = (summed[x] ?? 0) + m;
      });
    }
    return bestCentre(summed, view);
  });
}
