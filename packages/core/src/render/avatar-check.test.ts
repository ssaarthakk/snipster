import { describe, expect, it } from 'vitest';
import {
  avatarMoved,
  camFrameArgs,
  colorHistogram,
  histogramDistance,
  typical,
} from './avatar-check.ts';

// Raw rgb24 pixels, all one colour.
const solid = (r: number, g: number, b: number, pixels = 4) =>
  Uint8Array.from({ length: pixels * 3 }, (_, i) => [r, g, b][i % 3] ?? 0);

describe('colorHistogram', () => {
  it('puts each pixel in one of 64 colour bins, as a share of the pixels', () => {
    const rgb = Uint8Array.from([...solid(255, 0, 0, 3), ...solid(0, 0, 255, 1)]);
    const histogram = colorHistogram(rgb);
    expect(histogram).toHaveLength(64);
    expect(histogram[48]).toBe(0.75);
    expect(histogram[3]).toBe(0.25);
  });
});

describe('histogramDistance', () => {
  it('is 0 for the same colours and 2 for completely different ones', () => {
    const red = colorHistogram(solid(255, 0, 0));
    expect(histogramDistance(red, red)).toBe(0);
    expect(histogramDistance(red, colorHistogram(solid(0, 0, 255)))).toBe(2);
  });
});

describe('typical', () => {
  it('picks the sample closest to the others, so a few odd frames do not count', () => {
    const avatar = colorHistogram(solid(200, 30, 30));
    const game = colorHistogram(solid(20, 20, 20));
    expect(typical([game, avatar, avatar, avatar])).toEqual(avatar);
  });
});

describe('avatarMoved', () => {
  it('says the avatar moved when most pieces look unlike it', () => {
    expect(avatarMoved([1.1, 1.3, 0.4, 1.4])).toBe(true);
  });

  it('keeps a Short where only a moment looks different', () => {
    expect(avatarMoved([0.3, 0.5, 1.5, 0.4, 0.6])).toBe(false);
  });
});

describe('camFrameArgs', () => {
  it('grabs one small frame of the cam box at the given time', () => {
    const at = { file: 'video/02.mp4', seekS: 120.5 };
    const args = camFrameArgs({ x: 0.78, y: 0.56, w: 0.22, h: 0.44 }, at, 'cam.rgb');
    expect(args.join(' ')).toContain('-ss 120.500 -i video/02.mp4 -frames:v 1');
    expect(args.join(' ')).toContain('crop=iw*0.22:ih*0.44:iw*0.78:ih*0.56,scale=32:32');
    expect(args.at(-1)).toBe('cam.rgb');
  });
});
