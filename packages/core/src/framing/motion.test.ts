import { describe, expect, it } from 'vitest';
import { actionCentres } from './motion.ts';

const SIZE = { width: 320, height: 180 };

// A grey frame with bright rectangles on a dark background.
type Rect = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
function frame(rects: readonly Rect[], fill: (x: number) => number = () => 20): Uint8Array {
  const pixels = new Uint8Array(SIZE.width * SIZE.height);
  for (let y = 0; y < SIZE.height; y++) {
    for (let x = 0; x < SIZE.width; x++) {
      pixels[y * SIZE.width + x] = fill(x);
    }
  }
  for (const r of rects) {
    for (let y = r.y; y < r.y + r.h; y++) {
      pixels.fill(220, y * SIZE.width + r.x, y * SIZE.width + r.x + r.w);
    }
  }
  return pixels;
}

const VIEW = { cropW: 150, baseX: 160, mask: null };
// A block moving 4 px per frame near the right edge.
const movingBlock = (i: number) => ({ x: 250 + 4 * i, y: 80, w: 20, h: 20 });

describe('actionCentres', () => {
  it('follows a moving block away from the centre', () => {
    const frames = Array.from({ length: 10 }, (_, i) => frame([movingBlock(i)]));
    const centres = actionCentres(frames, SIZE, VIEW);
    centres.forEach((x, i) => {
      const block = movingBlock(i);
      expect(x - VIEW.cropW / 2).toBeLessThanOrEqual(block.x);
      expect(x + VIEW.cropW / 2).toBeGreaterThanOrEqual(block.x + block.w);
    });
  });

  it('ignores a still HUD and keeps the base when nothing else moves', () => {
    const hud = { x: 10, y: 10, w: 60, h: 40 };
    const frames = Array.from({ length: 10 }, () => frame([hud]));
    expect(actionCentres(frames, SIZE, VIEW)).toEqual(Array(10).fill(160));
  });

  it('ignores motion inside the masked cam box', () => {
    const frames = Array.from({ length: 10 }, (_, i) => frame([movingBlock(i)]));
    const mask = { x: 240, y: 60, w: 80, h: 60 };
    expect(actionCentres(frames, SIZE, { ...VIEW, mask })).toEqual(Array(10).fill(160));
  });

  it('stays on the base during a uniform pan of the whole frame', () => {
    // A stripe texture sliding 3 px per frame: every column changes about equally.
    const frames = Array.from({ length: 10 }, (_, i) =>
      frame([], (x) => (Math.floor((x + 3 * i) / 8) % 2 ? 200 : 40)),
    );
    expect(actionCentres(frames, SIZE, VIEW)).toEqual(Array(10).fill(160));
  });

  it('keeps the base for a single frame', () => {
    expect(actionCentres([frame([])], SIZE, VIEW)).toEqual([160]);
  });
});
