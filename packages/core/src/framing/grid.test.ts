import type { Piece, Shots } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { gridFrameArgs, scenesOf } from './grid.ts';

const SIZE = { width: 1920, height: 1080 };

const piece = (srcStart: number, srcEnd: number, x = 0): Piece => ({
  input: 0,
  srcStart,
  srcEnd,
  layout: 'stream',
  crops: [
    { x, y: 0, w: 1012, h: 1080 },
    { x: 0, y: 700, w: 506, h: 360 },
  ],
  zoom: 1,
  captionY: 1152,
  hookY: 150,
});

// One shot every 10 s.
const shots: Shots = {
  shots: Array.from({ length: 20 }, (_, i) => ({ index: i, start: i * 10, end: i * 10 + 10 })),
} as Shots;

describe('gridFrameArgs', () => {
  it('grabs one frame under a 16×9 grid labelled on every edge, with the crops outlined', () => {
    const args = gridFrameArgs('video/s1.mp4', 12.5, piece(0, 4).crops, SIZE, 'out.jpg');
    expect(args.slice(0, 7)).toEqual(['-v', 'error', '-y', '-ss', '12.500', '-i', 'video/s1.mp4']);
    const filters = args[args.indexOf('-vf') + 1] ?? '';
    expect(filters).toContain('drawgrid=w=iw/16:h=ih/9');
    // 16 column letters and 9 row numbers, each on two edges.
    expect(filters.match(/drawtext=/g)).toHaveLength(50);
    expect(filters).toContain("text='P'");
    // The cam panel in red at x 0, y 700/1080 of the frame.
    expect(filters).toContain('drawbox=x=iw*0.0000:y=ih*0.6481');
    expect(filters).toContain('color=red');
  });
});

describe('scenesOf', () => {
  it('makes one scene per camera shot, shown at the middle of its longest piece', () => {
    const scenes = scenesOf([piece(1, 3), piece(3, 8), piece(12, 15)], shots);
    expect(scenes.map((s) => [s.srcStart, s.srcEnd, s.atS])).toEqual([
      [1, 8, 5.5],
      [12, 15, 13.5],
    ]);
  });

  it('merges neighbouring shots into at most 6 scenes', () => {
    const many = Array.from({ length: 13 }, (_, i) => piece(i * 10 + 1, i * 10 + 3));
    const scenes = scenesOf(many, shots);
    expect(scenes).toHaveLength(5);
    expect(scenes[0]?.srcStart).toBe(1);
    expect(scenes.at(-1)?.srcEnd).toBe(123);
  });
});
