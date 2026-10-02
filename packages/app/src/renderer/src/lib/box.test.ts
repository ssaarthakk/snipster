import { describe, expect, it } from 'vitest';
import { dragBox } from './box.ts';

// The frame as shown on screen: 960 × 540 px.
const shown = { width: 960, height: 540 };

describe('dragBox', () => {
  it('turns a drag over the frame into a box in fractions of the frame', () => {
    expect(dragBox({ x: 0, y: 54 }, { x: 192, y: 216 }, shown)).toEqual({
      x: 0,
      y: 0.1,
      w: 0.2,
      h: 0.3,
    });
  });

  it('works when dragged from the bottom right to the top left', () => {
    expect(dragBox({ x: 192, y: 216 }, { x: 0, y: 54 }, shown)).toEqual({
      x: 0,
      y: 0.1,
      w: 0.2,
      h: 0.3,
    });
  });

  it('clamps a drag that leaves the frame', () => {
    expect(dragBox({ x: 768, y: 270 }, { x: 2000, y: 900 }, shown)).toEqual({
      x: 0.8,
      y: 0.5,
      w: 0.2,
      h: 0.5,
    });
  });

  it('ignores a click or a drag too small to be a camera', () => {
    expect(dragBox({ x: 100, y: 100 }, { x: 101, y: 101 }, shown)).toBeNull();
    expect(dragBox({ x: 100, y: 100 }, { x: 110, y: 300 }, shown)).toBeNull();
  });
});
