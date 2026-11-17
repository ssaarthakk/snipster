import { describe, expect, it } from 'vitest';
import { fakeHttp, jsonFixture, reply } from '../fake-http.ts';
import {
  finishedKickVods,
  kickFollowers,
  kickSlug,
  kickVod,
  kickVodChat,
  kickVodClips,
} from './kick.ts';

const VOD = 'https://kick.com/streamer/videos/903f5775-8dd3-47b2-bcfb-d2d018e677d7';

// The 10-minute fixture VOD runs 20:00:00–20:10:00. A page of chat is the messages before its cursor
// (a µs time): a burst of 25 in its last 0.5 s, then a quiet page that reaches back past its start.
const cursorAt = (time: string) => String(Date.parse(time) * 1000);
const CHAT_PAGES = new Map([
  [cursorAt('2026-11-11T20:10:00Z'), 'kick/messages-burst.json'],
  [cursorAt('2026-11-11T20:09:50Z'), 'kick/messages-quiet.json'],
]);
const SHORT_VOD = '22222222-2222-4222-8222-222222222222';

const chatPage = (cursor: string | null) => {
  const page = CHAT_PAGES.get(cursor ?? '');
  return page ? jsonFixture(page) : reply('', 500);
};

const kick = () =>
  fakeHttp((request) => {
    const path = request.url.pathname;
    if (path === '/api/v2/channels/668/messages') {
      return chatPage(request.url.searchParams.get('cursor'));
    }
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

describe('Kick chat of a VOD', () => {
  const chat = async () => {
    const { http, requests } = kick();
    const { rate } = await kickVodChat(http, { slug: 'streamer', uuid: SHORT_VOD });
    return { rate, calls: requests.filter((r) => r.url.pathname.endsWith('/messages')).length };
  };

  it('does read pages from the VOD’s end back to its start, from its channel', async () => {
    const { rate, calls } = await chat();
    expect(rate).toHaveLength(600);
    expect(calls).toBe(2);
  });

  it('does count each message in its second, and none from before the VOD', async () => {
    const { rate } = await chat();
    expect([rate[588], rate[581], rate[552], rate[535], rate[0]]).toEqual([1, 1, 1, 1, 0]);
    expect(rate.reduce((sum, n) => sum + n, 0)).toBe(504);
  });

  it('does fill and skip 10 s at the page’s rate when chat outran a page', async () => {
    // 25 messages in the 0.5 s the cursors span (their times have whole seconds only): 50 a second.
    expect((await chat()).rate.slice(590, 600)).toEqual(Array(10).fill(50));
  });

  it('does find no chat for a VOD no longer in the channel’s recent list', async () => {
    const uuid = '33333333-3333-4333-8333-333333333333';
    expect(await kickVodChat(kick().http, { slug: 'streamer', uuid })).toEqual({ rate: [] });
  });
});
