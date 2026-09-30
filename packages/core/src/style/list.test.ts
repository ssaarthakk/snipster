import { describe, expect, it } from 'vitest';
import { parseListing, pickReferences } from './list.ts';

const channel = { name: 'Clips', url: 'https://www.youtube.com/@clips/shorts' };

// The fields yt-dlp's flat listing of a /shorts tab has (views are rounded, duration is missing).
const listing = (entries: [string, number | null][]) =>
  JSON.stringify({
    _type: 'playlist',
    id: 'UCclips',
    entries: entries.map(([id, views]) => ({
      _type: 'url',
      ie_key: 'Youtube',
      id,
      title: `Short ${id}`,
      url: `https://www.youtube.com/shorts/${id}`,
      view_count: views,
      duration: null,
    })),
  });

describe('parseListing', () => {
  it('reads each Short with its channel and views', () => {
    expect(parseListing(listing([['abc', 9_800_000]]), channel)).toEqual([
      {
        url: 'https://www.youtube.com/shorts/abc',
        channel: 'Clips',
        title: 'Short abc',
        views: 9_800_000,
      },
    ]);
  });

  it('counts a Short without a view count as unviewed', () => {
    expect(parseListing(listing([['abc', null]]), channel)[0]?.views).toBe(0);
  });
});

describe('pickReferences', () => {
  const refs = (name: string, views: number[]) =>
    parseListing(listing(views.map((v, i) => [`${name}${i}`, v])), { ...channel, name });

  it('takes the most-viewed Shorts of each channel', () => {
    const picked = pickReferences([refs('a', [10, 300, 20]), refs('b', [5, 7])], 2);
    expect(picked.map((r) => r.url.split('/').at(-1))).toEqual(['a1', 'a2', 'b1', 'b0']);
  });

  it('counts a Short that two channels list only once', () => {
    const shared = refs('a', [100]);
    const other = [...shared.map((r) => ({ ...r, channel: 'b' })), ...refs('b', [5])];
    const picked = pickReferences([shared, other], 1);
    expect(picked.map((r) => r.url.split('/').at(-1))).toEqual(['a0', 'b0']);
  });
});
