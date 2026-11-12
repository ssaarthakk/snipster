import { describe, expect, it } from 'vitest';
import { fakeHttp, jsonFixture, reply } from '../fake-http.ts';
import { finishedKickVods, kickFollowers, kickSlug, kickVod, kickVodClips } from './kick.ts';

const VOD = 'https://kick.com/streamer/videos/903f5775-8dd3-47b2-bcfb-d2d018e677d7';

const kick = () =>
  fakeHttp((request) => {
    const path = request.url.pathname;
    if (path === '/api/v2/channels/streamer') {
      return jsonFixture('kick/channel.json');
    }
    if (path === '/api/v2/channels/streamer/videos') {
      return jsonFixture('kick/videos.json');
    }
    const cursor = request.url.searchParams.get('cursor');
    if (path === '/api/v2/channels/streamer/clips' && !cursor) {
      return jsonFixture('kick/clips.json');
    }
    return cursor?.includes('clip_B') ? jsonFixture('kick/clips-page2.json') : reply('', 500);
  });

describe('Kick links', () => {
  it('reads the slug of a channel link, and the slug and id of a VOD link', () => {
    expect(kickSlug('https://kick.com/Some_Streamer-1')).toBe('some_streamer-1');
    expect(kickSlug('https://www.kick.com/streamer/')).toBe('streamer');
    expect(kickSlug(VOD)).toBeNull();
    expect(kickSlug('https://www.twitch.tv/streamer')).toBeNull();
    expect(kickVod(VOD)).toEqual({
      slug: 'streamer',
      uuid: '903f5775-8dd3-47b2-bcfb-d2d018e677d7',
    });
    expect(kickVod('https://kick.com/streamer')).toBeNull();
  });
});

describe('Kick sources', () => {
  it('reads the follower count', async () => {
    expect(await kickFollowers(kick().http, 'streamer')).toBe(1568170);
  });

  it('keeps finished VODs of at least 30 minutes since the cutoff, not the live one', async () => {
    const since = new Date('2026-11-10T00:00:00Z');
    expect(await finishedKickVods(kick().http, { slug: 'streamer', since })).toEqual([
      { url: VOD, title: 'GTA RP all day', publishedAt: '2026-11-11T21:55:21.000Z' },
    ]);
  });
});

describe('Kick clips of a VOD', () => {
  it('places the VOD’s own clips in it, across pages, until clips are older than the VOD', async () => {
    const { http, requests } = kick();
    const clips = await kickVodClips(http, { slug: 'streamer', uuid: VOD.split('/').at(-1) ?? '' });
    expect(clips).toEqual([
      { offsetS: expect.closeTo(12989.47, 2), durationS: 63, views: 13972, gameId: '8' },
      { offsetS: 120, durationS: 40, views: 4345, gameId: '15' },
    ]);
    expect(requests.filter((r) => r.url.pathname.endsWith('/clips'))).toHaveLength(2);
  });

  it('gives no clips for a VOD no longer in the channel’s recent list', async () => {
    const { http } = kick();
    const uuid = '33333333-3333-4333-8333-333333333333';
    expect(await kickVodClips(http, { slug: 'streamer', uuid })).toEqual([]);
  });
});
