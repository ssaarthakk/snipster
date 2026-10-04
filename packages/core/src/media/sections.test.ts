import { describe, expect, it } from 'vitest';
import { MediaError } from '../errors.ts';
import { fullIndex, locate, sectionRanges, spreadTimes } from './sections.ts';

describe('sectionRanges', () => {
  it('adds a margin to each window and keeps them within the source', () => {
    expect(sectionRanges([{ start: 5, end: 100 }], 3600)).toEqual([{ start: 0, end: 110 }]);
    expect(sectionRanges([{ start: 3500, end: 3595 }], 3600)).toEqual([{ start: 3490, end: 3600 }]);
  });

  it('merges windows that overlap or nearly touch, so fewer pieces are downloaded', () => {
    const windows = [
      { start: 1000, end: 1200 },
      { start: 1215, end: 1300 },
      { start: 2000, end: 2100 },
      { start: 1100, end: 1150 },
    ];
    expect(sectionRanges(windows, 3600)).toEqual([
      { start: 990, end: 1310 },
      { start: 1990, end: 2110 },
    ]);
  });
});

const sections = [
  { file: 'video/00.mp4', start: 989.995, end: 1310 },
  { file: 'video/01.mp4', start: 1990.02, end: 2110 },
];

describe('locate', () => {
  it('finds the file that covers a span and the time to seek to in it', () => {
    expect(locate(sections, 2000, 2030)).toEqual({
      file: 'video/01.mp4',
      seekS: 9.98,
      sectionStart: 1990.02,
    });
  });

  it('throws when no single file covers the span', () => {
    expect(() => locate(sections, 1300, 1320)).toThrow(MediaError);
    expect(() => locate(sections, 1500, 1510)).toThrow(MediaError);
  });

  it('reads the whole source in full mode', () => {
    expect(locate(fullIndex(3600).sections, 1500, 1510)).toMatchObject({
      file: 'source.mp4',
      seekS: 1500,
    });
  });
});

describe('spreadTimes', () => {
  it('spreads sample times evenly over the video that was downloaded', () => {
    const times = spreadTimes(
      [
        { file: 'a', start: 0, end: 100 },
        { file: 'b', start: 1000, end: 1100 },
      ],
      4,
    );
    expect(times).toEqual([25, 75, 1025, 1075]);
  });
});
