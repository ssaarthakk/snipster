import { describe, expect, it } from 'vitest';
import { framingAnswerSchema, rangeArea } from './framing.ts';

describe('rangeArea', () => {
  it('turns a cell range into the part of the frame it covers', () => {
    expect(rangeArea('C6:D8')).toEqual({ x: 2 / 16, y: 5 / 9, w: 2 / 16, h: 3 / 9 });
  });

  it('reads one cell, a reversed range and lower case', () => {
    expect(rangeArea('P9')).toEqual({ x: 15 / 16, y: 8 / 9, w: 1 / 16, h: 1 / 9 });
    expect(rangeArea('d8:c6')).toEqual(rangeArea('C6:D8'));
  });

  it('rejects anything outside the grid', () => {
    expect([rangeArea('Q1'), rangeArea('A0'), rangeArea('A10'), rangeArea('left')]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('framingAnswerSchema', () => {
  const scene = { scene: 1, cam: 'A6:C9', action: null, note: 'avatar bottom left' };

  it('needs one answer per scene and valid ranges', () => {
    expect(framingAnswerSchema(1).safeParse({ scenes: [scene] }).success).toBe(true);
    expect(framingAnswerSchema(2).safeParse({ scenes: [scene] }).success).toBe(false);
    expect(framingAnswerSchema(1).safeParse({ scenes: [{ ...scene, cam: 'Z1' }] }).success).toBe(
      false,
    );
  });
});
