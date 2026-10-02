// The cam box you drag over a frame, as fractions of the frame (how sources store it).
import type { CamBox } from '@snipster/shared';

type Point = { readonly x: number; readonly y: number };
type Size = { readonly width: number; readonly height: number };

// A smaller drag is a click or a slip, not a camera.
const MIN_FRACTION = 0.02;

const round = (n: number) => Math.round(n * 10_000) / 10_000;
const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max);

export function dragBox(from: Point, to: Point, shown: Size): CamBox | null {
  const [x0, x1] = [clamp(from.x, shown.width), clamp(to.x, shown.width)].sort((a, b) => a - b);
  const [y0, y1] = [clamp(from.y, shown.height), clamp(to.y, shown.height)].sort((a, b) => a - b);
  const box = {
    x: round((x0 ?? 0) / shown.width),
    y: round((y0 ?? 0) / shown.height),
    w: round(((x1 ?? 0) - (x0 ?? 0)) / shown.width),
    h: round(((y1 ?? 0) - (y0 ?? 0)) / shown.height),
  };
  return box.w >= MIN_FRACTION && box.h >= MIN_FRACTION ? box : null;
}
