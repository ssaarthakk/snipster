import { describe, expect, it } from 'vitest';
import { silentSentences } from './silence.ts';

const span = (start: number, end: number) => ({ start, end });
const edges = (groups: ReturnType<typeof silentSentences>) =>
  groups.map((ticks) => [ticks[0]?.start, ticks.at(-1)?.end, ticks.length]);

describe('silentSentences', () => {
  it('does fill a 13 s gap with two silent sentences of about 1 s ticks', () => {
    const groups = silentSentences([span(0, 2), span(15, 17)], 17);
    expect(edges(groups)).toEqual([
      [2, 8.5, 7],
      [8.5, 15, 7],
    ]);
    expect(groups[0]?.[0]).toEqual({
      text: '',
      start: 2,
      end: 2.929,
      confidence: 1,
      speaker: '',
      silent: true,
    });
  });

  it('does leave a 2.9 s gap alone', () => {
    expect(silentSentences([span(0, 2), span(4.9, 6)], 6)).toEqual([]);
  });

  it('does fill before the first and after the last sentence', () => {
    expect(edges(silentSentences([span(5, 6)], 10))).toEqual([
      [0, 5, 5],
      [6, 10, 4],
    ]);
  });

  it('does fill a speechless file in equal parts of at most 10 s', () => {
    expect(edges(silentSentences([], 25))).toEqual([
      [0, 8.333, 8],
      [8.333, 16.667, 8],
      [16.667, 25, 8],
    ]);
  });

  it('does measure a gap from the latest end when sentences overlap', () => {
    expect(silentSentences([span(0, 9), span(8, 9.5), span(12, 13)], 13)).toEqual([]);
  });
});
