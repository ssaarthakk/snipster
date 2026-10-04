import { describe, expect, it } from 'vitest';
import { fakeHttp, fixture, jsonFixture, reply } from '../fake-http.ts';
import { finishedVods, twitchLogin, twitchToken, twitchUserId } from './twitch.ts';
import {
  channelHandle,
  finishedVideos,
  parseDuration,
  parseFeed,
  resolveChannelId,
} from './youtube.ts';

describe('parseFeed', () => {
  it('reads each video id, title and publish time from a channel feed', () => {
    expect(parseFeed(fixture('feeds/youtube-channel.xml'))).toEqual([
      {
        videoId: 'finished001',
        title: 'Finished stream & more',
        published: '2026-10-02T20:05:00+00:00',
      },
      { videoId: 'liveNow0001', title: 'Live now', published: '2026-10-03T08:00:00+00:00' },
    ]);
  });
});

describe('parseDuration', () => {
  it('reads YouTube (ISO 8601) and Twitch durations in seconds', () => {
    expect(parseDuration('PT3H2M10S')).toBe(10930);
    expect(parseDuration('PT45S')).toBe(45);
    expect(parseDuration('P0D')).toBe(0);
    expect(parseDuration('2h59m23s')).toBe(10763);
    expect(parseDuration('12m5s')).toBe(725);
  });
});

describe('YouTube sources', () => {
  it('reads a channel id from its URL, or looks up its handle', async () => {
    expect(channelHandle('https://www.youtube.com/@CaseOh_')).toBe('@CaseOh_');
    const direct = fakeHttp(() => undefined).http;
    expect(
      await resolveChannelId(direct, 'token', 'https://www.youtube.com/channel/UCabc123'),
    ).toEqual({ id: 'UCabc123', units: 0 });
    const lookup = fakeHttp(() => jsonFixture('youtube/channels-mine.json'));
    expect(await resolveChannelId(lookup.http, 'token', 'https://www.youtube.com/@x')).toEqual({
      id: 'UCtestStreamers0000000000',
      units: 1,
    });
    expect(lookup.requests[0]?.url.searchParams.get('forHandle')).toBe('@x');
  });

  it('keeps finished streams of at least 30 minutes published since the cutoff', async () => {
    const { http } = fakeHttp((request) =>
      request.url.pathname.startsWith('/feeds/')
        ? reply(fixture('feeds/youtube-channel.xml'))
        : jsonFixture('youtube/videos-discovery.json'),
    );
    const since = new Date('2026-10-01T00:00:00Z');
    expect(await finishedVideos(http, 'token', { channelId: 'UCsource', since })).toEqual({
      videos: [
        {
          url: 'https://www.youtube.com/watch?v=finished001',
          title: 'Finished stream',
          publishedAt: '2026-10-02T20:00:00Z',
        },
      ],
      units: 1,
    });
  });
});

describe('YouTube sources when the feed fails', () => {
  it('reads the channel’s uploads playlist instead (1 unit more)', async () => {
    const { http, requests } = fakeHttp((request) => {
      if (request.url.pathname.startsWith('/feeds/')) {
        return reply('', 500);
      }
      return request.url.pathname.endsWith('/playlistItems')
        ? jsonFixture('youtube/playlist-uploads.json')
        : jsonFixture('youtube/videos-discovery.json');
    });
    const since = new Date('2026-10-01T00:00:00Z');
    const found = await finishedVideos(http, 'token', { channelId: 'UCsource', since });
    expect(found.videos.map((v) => v.url)).toEqual(['https://www.youtube.com/watch?v=finished001']);
    expect(found.units).toBe(2);
    const playlist = requests.find((r) => r.url.pathname.endsWith('/playlistItems'));
    expect(playlist?.url.searchParams.get('playlistId')).toBe('UUsource');
    const videos = requests.find((r) => r.url.pathname.endsWith('/videos'));
    expect(videos?.url.searchParams.get('id')).toBe('finished001,liveNow0001');
  });
});

describe('Twitch sources', () => {
  it('reads the login from a channel URL', () => {
    expect(twitchLogin('https://www.twitch.tv/xqc')).toBe('xqc');
    expect(twitchLogin('https://www.twitch.tv/videos/123')).toBeNull();
  });

  it('gets an app token and the user id', async () => {
    const { http } = fakeHttp((request) =>
      request.url.host === 'id.twitch.tv'
        ? jsonFixture('twitch/token.json')
        : jsonFixture('twitch/users.json'),
    );
    const token = await twitchToken(http, { clientId: 'cid', clientSecret: 'cs' });
    expect(token).toBe('twitch-app-token');
    const auth = { clientId: 'cid', token };
    expect(await twitchUserId(http, auth, 'xqc')).toBe('71092938');
  });

  const twitch = (streams: string) =>
    fakeHttp((request) =>
      request.url.pathname.endsWith('/videos')
        ? jsonFixture('twitch/videos.json')
        : jsonFixture(`twitch/${streams}.json`),
    ).http;
  const auth = { clientId: 'cid', token: 't' };
  const since = new Date('2026-09-30T00:00:00Z');

  it('skips the VOD still recording while the channel is live, and short ones', async () => {
    const vods = await finishedVods(twitch('streams-live'), auth, { userId: '71092938', since });
    expect(vods.map((v) => v.url)).toEqual(['https://www.twitch.tv/videos/2882100152']);
  });

  it('keeps the newest VOD once the channel is offline', async () => {
    const vods = await finishedVods(twitch('streams-offline'), auth, { userId: '71092938', since });
    expect(vods.map((v) => v.url)).toEqual([
      'https://www.twitch.tv/videos/2900000001',
      'https://www.twitch.tv/videos/2882100152',
    ]);
  });
});
