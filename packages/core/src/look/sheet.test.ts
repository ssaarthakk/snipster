import { describe, expect, it } from 'vitest';
import { sheetArgs, sheetsOf, tileTimes } from './sheet.ts';

describe('tileTimes', () => {
  it('does take one frame every 2 s of the moment', () => {
    expect(tileTimes([{ start: 100, end: 110 }])).toEqual([101, 103, 105, 107, 109]);
  });

  it('does spread at most 18 frames evenly over a long moment, across its spans', () => {
    const times = tileTimes([
      { start: 0, end: 36 },
      { start: 100, end: 136 },
    ]);
    expect(times).toHaveLength(18);
    expect(times.slice(8, 10)).toEqual([34, 102]);
  });

  it('does take at least 2 frames of a very short moment', () => {
    expect(tileTimes([{ start: 10, end: 11 }])).toEqual([10.25, 10.75]);
  });
});

describe('sheetsOf', () => {
  it('does fill one sheet with up to 9 tiles', () => {
    expect(sheetsOf(5)).toEqual([[1, 2, 3, 4, 5]]);
  });

  it('does split more tiles evenly over sheets of 9, numbered on', () => {
    expect(sheetsOf(11)).toEqual([
      [1, 2, 3, 4, 5, 6],
      [7, 8, 9, 10, 11],
    ]);
  });
});

describe('sheetArgs', () => {
  const tiles = [
    { n: 7, atS: 3725, file: 'source.mp4', seekS: 3725 },
    { n: 8, atS: 3727, file: 'source.mp4', seekS: 3727 },
    { n: 9, atS: 3729, file: 'source.mp4', seekS: 3729 },
    { n: 10, atS: 3731, file: 'source.mp4', seekS: 3731 },
  ];
  const args = sheetArgs(tiles, 'look/c01/sheet-2.jpg');
  const graph = args[args.indexOf('-filter_complex') + 1] ?? '';

  it('does seek each tile’s frame in its own input', () => {
    expect(args.slice(0, 12)).toEqual([
      ...['-v', 'error', '-y'],
      ...['-ss', '3725.000', '-i', 'source.mp4'],
      ...['-ss', '3727.000', '-i', 'source.mp4'],
      '-ss',
    ]);
    expect(args.at(-1)).toBe('look/c01/sheet-2.jpg');
  });

  it('does stamp each tile with its number and source clock', () => {
    expect(graph).toContain(":text='#7 1\\:02\\:05'[t0]");
    expect(graph).toContain(":text='#10 1\\:02\\:11'[t3]");
  });

  it('does lay the tiles out 3 to a row', () => {
    expect(graph).toContain('xstack=inputs=4:layout=0_0|512_0|1024_0|0_288:fill=black');
  });
});
