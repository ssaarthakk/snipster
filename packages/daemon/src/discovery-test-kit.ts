// The discovery tests' shared setup: fake Kick, Twitch and YouTube APIs and an in-memory database.
import {
  insertJob,
  insertPost,
  openDb,
  saveChannel,
  savePostStats,
  saveSource,
  setJobStatus,
  updatePost,
  writeSecret,
  writeSettings,
} from '@snipster/core';
import { fakeHttp, fixture, jsonFixture, type Request, reply } from '@snipster/core/fake-http';
import { DEFAULT_SETTINGS, type FocusGame } from '@snipster/shared';

// Kick (channel, videos), Twitch (token, users, followers, videos, streams) and YouTube (token,
// feed, channels, videos).
export const routes: [(r: Request) => boolean, () => Response][] = [
  [
    (r) => r.url.host === 'kick.com' && r.url.pathname.endsWith('/videos'),
    () => jsonFixture('kick/videos.json'),
  ],
  [(r) => r.url.host === 'kick.com', () => jsonFixture('kick/channel.json')],
  [(r) => r.url.host === 'id.twitch.tv', () => jsonFixture('twitch/token.json')],
  [(r) => r.url.pathname.endsWith('/helix/users'), () => jsonFixture('twitch/users.json')],
  [(r) => r.url.pathname.endsWith('/followers'), () => jsonFixture('twitch/followers.json')],
  [(r) => r.url.pathname.endsWith('/helix/videos'), () => jsonFixture('twitch/videos.json')],
  [(r) => r.url.pathname.endsWith('/helix/streams'), () => jsonFixture('twitch/streams-live.json')],
  [(r) => r.url.pathname.endsWith('/helix/games'), () => jsonFixture('twitch/games.json')],
  // Chat clipped xQc's finished VOD while it played the game in games.json.
  [
    (r) => r.url.pathname.endsWith('/helix/clips'),
    () =>
      reply(
        JSON.stringify({
          data: [
            {
              video_id: '2882100152',
              vod_offset: 600,
              view_count: 800,
              game_id: '1546803045',
              duration: 30,
            },
          ],
          pagination: {},
        }),
      ),
  ],
  [
    (r) => r.url.host === 'oauth2.googleapis.com',
    () => jsonFixture('youtube/token-refreshed.json'),
  ],
  [(r) => r.url.pathname.startsWith('/feeds/'), () => reply(fixture('feeds/youtube-channel.xml'))],
  [
    (r) => r.url.pathname.endsWith('/channels') && r.url.searchParams.get('part') === 'statistics',
    () => jsonFixture('youtube/channels-statistics.json'),
  ],
  [(r) => r.url.pathname.endsWith('/channels'), () => jsonFixture('youtube/channels-mine.json')],
  [(r) => r.url.pathname.endsWith('/videos'), () => jsonFixture('youtube/videos-discovery.json')],
];

// 2026-10-03 12:00: the 3-day lookback reaches back to 2026-09-30 12:00.
export type Options = {
  autonomous?: boolean;
  allowed?: boolean;
  twitchApp?: boolean;
  perNight?: number;
  focus?: Partial<FocusGame>;
};

export function setup(options: Options = {}) {
  const db = openDb(':memory:');
  writeSettings(db, {
    ...DEFAULT_SETTINGS,
    autonomy: {
      ...DEFAULT_SETTINGS.autonomy,
      enabled: options.autonomous ?? true,
      jobsPerNight: options.perNight ?? 3,
      focusGame: { ...DEFAULT_SETTINGS.autonomy.focusGame, ...options.focus },
    },
  });
  if (options.twitchApp ?? true) {
    writeSecret(db, 'twitch', { clientId: 'cid', clientSecret: 'cs' });
  }
  const { http, requests } = fakeHttp((r) => routes.find(([matches]) => matches(r))?.[1]());
  const woken: string[] = [];
  const deps = {
    db,
    http,
    now: () => new Date('2026-10-03T12:00:00Z'),
    tz: 'UTC',
    publish: () => {},
    wake: () => woken.push('wake'),
  };
  const twitch = saveSource(db, {
    name: 'xQc',
    channelUrl: 'https://www.twitch.tv/xqc',
    niche: 'streamers',
    allowed: options.allowed ?? true,
    post: true,
    cam: null,
  });
  return { db, deps, requests, woken, twitch };
}

// A second streamers source on YouTube, whose stream (2026-10-02) is newer than xQc's (10-01).
export const addPeanut = (db: ReturnType<typeof openDb>) => {
  writeSecret(db, 'google', { clientId: 'c', clientSecret: 's' });
  saveChannel(db, { niche: 'vtubers', channelId: 'UCmine', title: 'Mine', refreshToken: 'r' });
  return saveSource(db, {
    name: 'TheBurntPeanut',
    channelUrl: 'https://www.youtube.com/@y',
    niche: 'streamers',
    allowed: true,
    post: true,
    cam: null,
  });
};

// An earlier job of the source with 3 published Shorts, each with these views.
export const clippedBefore = (db: ReturnType<typeof openDb>, sourceId: string, views: number) => {
  const jobId = `old-${sourceId}`;
  insertJob(db, { id: jobId, url: `https://example.com/${jobId}`, sourceId });
  setJobStatus(db, jobId, 'done');
  const slotAt = '2026-09-20T12:00:00Z';
  for (const nn of ['01', '02', '03']) {
    const post = insertPost(db, { jobId, nn, niche: 'streamers', slotAt, title: nn });
    updatePost(db, post.id, { state: 'published', videoId: `${jobId}-${nn}` });
    const numbers = { views, engagedViews: 0, avgViewPct: 50, avgViewS: 10, likes: 0 };
    savePostStats(db, post.id, { ...numbers, subsGained: 0, final: true, capturedAt: slotAt });
  }
};
