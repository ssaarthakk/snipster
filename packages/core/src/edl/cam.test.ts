import type { Box } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { camFor } from './cam.ts';

const SIZE = { width: 1920, height: 1080 };
// xQc's face as the edge-tile scan found it (2026-10-02, VOD 2882100152): GTA, cam left-middle;
// browser, cam bottom-left.
const GTA_FACE = { x: 0.102, y: 0.284, w: 0.05, h: 0.096 };
const BROWSER_FACE = { x: 0.101, y: 0.813, w: 0.054, h: 0.109 };
// A face in a video he watches: large and in the middle.
const WATCHED_FACE = { x: 0.35, y: 0.3, w: 0.2, h: 0.35 };
// A streamer inside a TikTok he watches, near the left edge (Short 03 of that VOD).
const TIKTOK_FACE = { x: 0.21, y: 0.25, w: 0.08, h: 0.17 };

// Two samples a second from `start` for `seconds`; `boxesAt(i)` is what sample i found.
const scan = (start: number, seconds: number, boxesAt: (i: number) => Box[]) =>
  Array.from({ length: seconds * 2 }, (_, i) => ({ t: start + i / 2, boxes: boxesAt(i) }));

const piece = { srcStart: 100, srcEnd: 104 };
const gta = scan(98, 8, () => [GTA_FACE]);
// A box that contains no face (for a cam that was not found).
const NO_BOX = { x: 0, y: 0, w: 0, h: 0 };
const inside = (outer: Box, inner: Box) =>
  inner.x * SIZE.width >= outer.x &&
  (inner.x + inner.w) * SIZE.width <= outer.x + outer.w &&
  inner.y * SIZE.height >= outer.y &&
  (inner.y + inner.h) * SIZE.height <= outer.y + outer.h;

describe('camFor', () => {
  it('finds the facecam around a small face near the edge in most of the piece', () => {
    const cam = camFor(gta, piece, null, SIZE);
    expect(cam && inside(cam, GTA_FACE)).toBe(true);
    // The stream layout's cam panel is 1080×768.
    expect((cam?.w ?? 0) / (cam?.h ?? 1)).toBeCloseTo(1080 / 768, 1);
  });

  it('finds no cam when no face is seen (a game scene without a facecam)', () => {
    expect(
      camFor(
        scan(98, 8, () => []),
        piece,
        null,
        SIZE,
      ),
    ).toBeNull();
  });

  it('finds no cam for a large face in the middle (a video being watched)', () => {
    expect(
      camFor(
        scan(98, 8, () => [WATCHED_FACE]),
        piece,
        null,
        SIZE,
      ),
    ).toBeNull();
  });

  it('finds no cam in a wide podcast shot (guests near the edges are not tiny)', () => {
    const guests = [
      { x: 0.2, y: 0.3, w: 0.1, h: 0.18 },
      { x: 0.72, y: 0.3, w: 0.1, h: 0.18 },
    ];
    expect(
      camFor(
        scan(98, 8, () => guests),
        piece,
        null,
        SIZE,
      ),
    ).toBeNull();
  });

  it('finds no cam when the face shows up in only a few samples', () => {
    const rare = scan(98, 8, (i) => (i % 4 === 0 ? [GTA_FACE] : []));
    expect(camFor(rare, piece, null, SIZE)).toBeNull();
  });

  it('keeps the panel inside the saved cam box when the face is inside it', () => {
    const saved = { x: 0, y: 180, w: 420, h: 340 };
    const cam = camFor(gta, piece, saved, SIZE) ?? NO_BOX;
    expect(cam.x).toBeGreaterThanOrEqual(saved.x);
    expect(cam.x + cam.w).toBeLessThanOrEqual(saved.x + saved.w + 0.001);
    expect(cam.y + cam.h).toBeLessThanOrEqual(saved.y + saved.h + 0.001);
  });

  it('centers the panel on the face in a saved box drawn wider than the panel', () => {
    // xQc's GTA face is centered at x 0.127 (244 px); the box runs from 0 to 900 px wide.
    const wide = { x: 0, y: 200, w: 900, h: 340 };
    const cam = camFor(gta, piece, wide, SIZE) ?? NO_BOX;
    expect(cam.x + cam.w / 2).toBeCloseTo((GTA_FACE.x + GTA_FACE.w / 2) * SIZE.width, 0);
  });

  it('gives every piece of the Short the same panel for one cam', () => {
    // The face drifts a little from sample to sample.
    const drifting = scan(0, 30, (i) => [{ ...GTA_FACE, x: GTA_FACE.x + (i % 5) * 0.004 }]);
    const first = camFor(drifting, { srcStart: 2, srcEnd: 5 }, null, SIZE);
    expect(camFor(drifting, { srcStart: 20, srcEnd: 23 }, null, SIZE)).toEqual(first);
  });

  it('follows the face when the cam moved away from the saved box', () => {
    const saved = { x: 0, y: 180, w: 420, h: 340 };
    const cam = camFor(
      scan(98, 8, () => [BROWSER_FACE]),
      piece,
      saved,
      SIZE,
    );
    expect(cam).not.toEqual(saved);
    expect(cam && inside(cam, BROWSER_FACE)).toBe(true);
  });

  it('picks the facecam over a small face near the edge that comes and goes', () => {
    // A game character on the right, in two of every three samples.
    const passerby = { x: 0.85, y: 0.55, w: 0.05, h: 0.09 };
    const both = scan(98, 8, (i) => (i % 3 ? [passerby, GTA_FACE] : [GTA_FACE]));
    expect(inside(camFor(both, piece, null, SIZE) ?? NO_BOX, GTA_FACE)).toBe(true);
  });

  it('picks the face seen through the whole Short when two stay through the piece', () => {
    // The TikTok plays only around this piece; xQc's cam is on screen the whole Short.
    const short = [
      ...scan(80, 18, () => [BROWSER_FACE]),
      ...scan(98, 8, () => [{ ...TIKTOK_FACE, w: 0.05, h: 0.09 }, BROWSER_FACE]),
    ];
    expect(inside(camFor(short, piece, null, SIZE) ?? NO_BOX, BROWSER_FACE)).toBe(true);
  });

  it('only looks at samples near the piece', () => {
    const elsewhere = scan(0, 10, () => [GTA_FACE]);
    expect(camFor([...elsewhere, ...scan(98, 8, () => [])], piece, null, SIZE)).toBeNull();
  });
});
