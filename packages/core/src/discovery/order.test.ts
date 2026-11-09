import { describe, expect, it } from 'vitest';
import { type Creator, orderFound } from './order.ts';

// A creator's stream published on that day of October 2026.
const video = (id: string, day: number, focus = false) => ({
  url: `${id}-${day}`,
  title: '',
  publishedAt: new Date(Date.UTC(2026, 9, day)).toISOString(),
  focus,
});

const creator = (c: Partial<Creator>): Creator => ({
  clipped: true,
  followers: null,
  views: [],
  ...c,
});

// A creator with its found streams (none of the focus game), published on the given days.
const found = (id: string, c: Partial<Creator>, ...days: number[]) => ({
  creator: creator(c),
  videos: days.map((day) => video(id, day)),
});

const urls = (list: ReturnType<typeof found>[]) => orderFound(list).map(({ video }) => video.url);

describe('orderFound', () => {
  it('tries creators never clipped first, most followers first', () => {
    const list = [
      found('kai', { views: [4000, 4000, 4000] }, 3),
      found('small', { clipped: false, followers: 100 }, 3),
      found('big', { clipped: false, followers: 9000 }, 1),
    ];
    expect(urls(list)).toEqual(['big-1', 'small-3', 'kai-3']);
  });

  it('ranks clipped creators by the average views of their Shorts', () => {
    const list = [
      found('caseoh', { views: [600, 600, 600] }, 3),
      found('kai', { views: [3000, 4000, 5000] }, 1),
    ];
    expect(urls(list)).toEqual(['kai-1', 'caseoh-3']);
  });

  it('gives a clipped creator whose numbers are not in yet the median of the others', () => {
    const list = [
      found('low', { views: [100, 100, 100] }, 3),
      found('waiting', { views: [9000] }, 3),
      found('mid', { views: [500, 500, 500] }, 2),
      found('high', { views: [900, 900, 900] }, 1),
    ];
    // Median of 100, 500 and 900: 500, tied with mid, whose stream is older.
    expect(urls(list)).toEqual(['high-1', 'waiting-3', 'mid-2', 'low-3']);
  });

  it('takes each creator’s newest stream before anyone’s second', () => {
    const list = [
      found('kai', { views: [4000, 4000, 4000] }, 1, 3),
      found('caseoh', { views: [600, 600, 600] }, 2),
    ];
    expect(urls(list)).toEqual(['kai-3', 'caseoh-2', 'kai-1']);
  });

  it('puts the newest stream first between equal creators', () => {
    const list = [found('a', {}, 1), found('b', {}, 2)];
    expect(urls(list)).toEqual(['b-2', 'a-1']);
  });

  it('puts a focus stream of a weak creator before any other stream of Kai', () => {
    const list = [
      found('kai', { views: [4000, 4000, 4000] }, 3),
      { creator: creator({ views: [100, 100, 100] }), videos: [video('weak', 1, true)] },
    ];
    expect(urls(list)).toEqual(['weak-1', 'kai-3']);
  });

  it('still takes each creator’s newest focus stream before anyone’s second', () => {
    const kai = creator({ views: [4000, 4000, 4000] });
    const list = [
      { creator: kai, videos: [video('kai', 4), video('kai', 2, true), video('kai', 1, true)] },
      { creator: creator({ views: [600, 600, 600] }), videos: [video('caseoh', 3, true)] },
    ];
    expect(urls(list)).toEqual(['kai-2', 'caseoh-3', 'kai-1', 'kai-4']);
  });
});
