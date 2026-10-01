import { describe, expect, it } from 'vitest';
import { captionFrameTimes, contactSheetArgs, frameArgs, sheetRows } from './sheets.ts';

// A caption line per [start, words]: each word lasts 0.3 s.
const lines = (...spec: [number, number][]) =>
  spec.flatMap(([start, words]) =>
    Array.from({ length: words }, (_, i) => ({
      text: 'w',
      start: start + i * 0.3,
      end: start + i * 0.3 + 0.3,
      lineStart: i === 0,
    })),
  );

describe('contactSheetArgs', () => {
  it('tiles a frame every 1.5 s, 5 across, each stamped with its time', () => {
    const vf = contactSheetArgs('shorts/01.mp4', 20, 'sheet.jpg').join(' ');
    expect(vf).toContain('fps=1/1.5,scale=270:-2,drawtext=');
    expect(vf).toContain(String.raw`text='%{pts\:hms}'`);
    expect(vf).toContain('tile=5x3');
  });

  it('adds rows for a longer Short', () => {
    expect([sheetRows(7), sheetRows(45)]).toEqual([1, 6]);
  });
});

describe('frameArgs', () => {
  it('grabs one smaller frame at the given time', () => {
    expect(frameArgs('shorts/01.mp4', 0.1, 'hook.jpg').join(' ')).toContain(
      '-ss 0.100 -i shorts/01.mp4 -frames:v 1 -vf scale=720:-2',
    );
  });
});

describe('captionFrameTimes', () => {
  it('picks the middles of the 4 busiest caption lines, in time order', () => {
    const captions = lines([0, 2], [2, 6], [5, 3], [8, 5], [11, 1], [13, 4], [16, 7]);
    expect(captionFrameTimes(captions, 20)).toEqual([2.9, 8.75, 13.6, 17.05]);
  });

  it('fills a Short with few lines with evenly spaced times', () => {
    expect(captionFrameTimes(lines([1, 3]), 20)).toEqual([1.45, 4, 8, 12]);
  });
});
