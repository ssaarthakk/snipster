import type { Layout } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import type { Framing } from './reframe.ts';
import { type FramedSpan, steadyFramings } from './steady.ts';

// A framing whose crop x tells the pieces apart.
const framing = (layout: Layout, x = 0): Framing => ({
  layout,
  crops: layout === 'fallback' ? [] : [{ x, y: 0, w: 100, h: 100 }],
  captionY: 1000,
  hookY: 100,
});

// Back-to-back pieces: [layout, seconds, shot?, crop x?].
function spans(...list: [Layout, number, number?, number?][]): FramedSpan[] {
  let t = 0;
  return list.map(([layout, seconds, shot = 0, x = 0]) => {
    const span = { srcStart: t, srcEnd: t + seconds, shot, framing: framing(layout, x) };
    t += seconds;
    return span;
  });
}

const steadyFramingsOf = (input: readonly FramedSpan[]) =>
  steadyFramings(input).map((s) => s.framing);
const layouts = (framings: readonly Framing[]) => framings.map((f) => f.layout);

describe('steadyFramings', () => {
  it('keeps the stream layout when the cam was missed for a while (no blurred full frame)', () => {
    const steady = steadyFramingsOf(
      spans(['fallback', 11.5], ['stream', 4.3, 0, 7], ['fallback', 3.9], ['stream', 3.4, 0, 9]),
    );
    expect(layouts(steady)).toEqual(['stream', 'stream', 'stream', 'stream']);
    // Each borrows the nearest stream piece's crops.
    expect(steady.map((f) => f.crops[0]?.x)).toEqual([7, 7, 7, 9]);
  });

  it('borrows a stream framing from the same shot before a nearer one in another shot', () => {
    const steady = steadyFramingsOf(
      spans(['stream', 4, 0, 1], ['fallback', 4, 1], ['stream', 4, 1, 2], ['stream', 4, 1, 3]),
    );
    expect(steady[1]?.crops[0]?.x).toBe(2);
  });

  it('turns a single crop into the stream layout within a shot where the cam shows', () => {
    const steady = steadyFramingsOf(spans(['single', 6], ['stream', 5, 0, 4], ['single', 4]));
    expect(layouts(steady)).toEqual(['stream', 'stream', 'stream']);
  });

  it('keeps a single crop in a shot without a cam', () => {
    const steady = steadyFramingsOf(spans(['stream', 6], ['single', 5, 1]));
    expect(layouts(steady)).toEqual(['stream', 'single']);
  });

  it('absorbs a layout run under 3 s into its longer neighbour', () => {
    const steady = steadyFramingsOf(
      spans(['single', 6, 0, 1], ['split', 1.5, 0], ['single', 4, 0, 2], ['split', 5, 1]),
    );
    expect(layouts(steady)).toEqual(['single', 'single', 'single', 'split']);
    expect(steady[1]?.crops[0]?.x).toBe(1);
  });

  it('leaves a Short with one layout as it is', () => {
    const input = spans(['single', 2, 0, 1], ['single', 2, 0, 2]);
    expect(steadyFramingsOf(input)).toEqual(input.map((s) => s.framing));
  });
});
