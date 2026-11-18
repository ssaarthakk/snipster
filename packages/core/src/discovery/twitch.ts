// New finished VODs on a Twitch source (product-plan §10 Sources), through Helix with an app token
// (client credentials: no user login). While the channel is live, its newest VOD is still being
// recorded, so it waits until the stream ends.
import type { TwitchClient, TwitchClips } from '@snipster/shared';
import { z } from 'zod';
import { TwitchError } from '../errors.ts';
import type { Http } from '../http.ts';
import { type FoundVideo, MIN_DURATION_S, parseDuration } from './youtube.ts';

const HELIX = 'https://api.twitch.tv/helix';

export type TwitchAuth = { readonly clientId: string; readonly token: string };

// "https://www.twitch.tv/xqc" → "xqc" (a VOD or clip URL is not a channel).
export const twitchLogin = (url: string) =>
  /twitch\.tv\/([A-Za-z0-9_]{3,25})\/?$/.exec(url)?.[1]?.toLowerCase() ?? null;

// "https://www.twitch.tv/videos/2882100152" → "2882100152".
export const twitchVodId = (url: string) => /twitch\.tv\/videos\/(\d+)/.exec(url)?.[1] ?? null;

export async function twitchToken(http: Http, client: TwitchClient): Promise<string> {
  const params = new URLSearchParams({
    client_id: client.clientId,
    client_secret: client.clientSecret,
    grant_type: 'client_credentials',
  });
  const response = await http(`https://id.twitch.tv/oauth2/token?${params}`, { method: 'POST' });
  if (!response.ok) {
    throw new TwitchError(`Twitch refused the app's client ID or secret (HTTP ${response.status})`);
  }
  return z.object({ access_token: z.string() }).parse(await response.json()).access_token;
}

async function helix<T>(http: Http, auth: TwitchAuth, path: string, schema: z.ZodType<T>) {
  const response = await http(`${HELIX}/${path}`, {
    headers: { authorization: `Bearer ${auth.token}`, 'client-id': auth.clientId },
  });
  if (!response.ok) {
    throw new TwitchError(`Twitch ${path.split('?')[0]} answered HTTP ${response.status}`);
  }
  return schema.parse(await response.json());
}

const DataSchema = <T extends z.ZodType>(item: T) => z.object({ data: z.array(item) });

export async function twitchUserId(http: Http, auth: TwitchAuth, login: string): Promise<string> {
  const users = await helix(
    http,
    auth,
    `users?login=${login}`,
    DataSchema(z.object({ id: z.string() })),
  );
  const id = users.data[0]?.id;
  if (!id) {
    throw new TwitchError(`No Twitch channel named ${login}`);
  }
  return id;
}

// The app token gets only the total, which is all discovery needs.
export async function twitchFollowers(http: Http, auth: TwitchAuth, userId: string) {
  const followers = await helix(
    http,
    auth,
    `channels/followers?broadcaster_id=${userId}&first=1`,
    z.object({ total: z.number() }),
  );
  return followers.total;
}

// The name must match Twitch's category title exactly; null when there is no such game.
export async function twitchGameId(http: Http, auth: TwitchAuth, name: string) {
  const games = await helix(
    http,
    auth,
    `games?${new URLSearchParams({ name })}`,
    DataSchema(z.object({ id: z.string() })),
  );
  return games.data[0]?.id ?? null;
}

// The English streams live in a game now, most viewers first (one page of 50).
export async function gameStreams(http: Http, auth: TwitchAuth, gameId: string) {
  const streams = await helix(
    http,
    auth,
    `streams?game_id=${gameId}&language=en&first=50`,
    DataSchema(z.object({ user_id: z.string(), user_login: z.string(), viewer_count: z.number() })),
  );
  return streams.data.map((s) => ({
    userId: s.user_id,
    login: s.user_login,
    viewers: s.viewer_count,
  }));
}

// The channel's stream if it is live now (15c): its game, title and start.
export async function twitchLive(http: Http, auth: TwitchAuth, userId: string) {
  const streams = await helix(
    http,
    auth,
    `streams?user_id=${userId}`,
    DataSchema(
      z.object({
        game_id: z.string(),
        title: z.string(),
        started_at: z.string(),
        viewer_count: z.number(),
      }),
    ),
  );
  const [stream] = streams.data;
  return stream
    ? {
        gameId: stream.game_id,
        title: stream.title,
        startedAt: Date.parse(stream.started_at),
        viewers: stream.viewer_count,
      }
    : null;
}

const VideoSchema = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  created_at: z.string(),
  duration: z.string(),
  stream_id: z.string().nullable().optional(),
});

type Query = { readonly userId: string; readonly since: Date };

export async function finishedVods(
  http: Http,
  auth: TwitchAuth,
  query: Query,
): Promise<FoundVideo[]> {
  const videos = await helix(
    http,
    auth,
    `videos?user_id=${query.userId}&type=archive&first=20`,
    DataSchema(VideoSchema),
  );
  const streams = await helix(
    http,
    auth,
    `streams?user_id=${query.userId}`,
    DataSchema(z.object({ id: z.string() })),
  );
  const live = streams.data[0]?.id;
  return videos.data
    .filter((v) => !live || v.stream_id !== live)
    .filter((v) => parseDuration(v.duration) >= MIN_DURATION_S)
    .filter((v) => Date.parse(v.created_at) >= query.since.getTime())
    .map((v) => ({ url: v.url, title: v.title, publishedAt: v.created_at }));
}

// Helix returns a broadcaster's clips by views, most first; `video_id` is "" and `vod_offset` null
// when the clip has no VOD (yet).
const ClipsPageSchema = DataSchema(
  z.object({
    video_id: z.string(),
    vod_offset: z.number().nullable(),
    view_count: z.number().int(),
    game_id: z.string(),
    duration: z.number(),
  }),
).extend({ pagination: z.object({ cursor: z.string().optional() }) });

// ponytail: 5 pages (the 500 most viewed clips); raise it if big streams lose real moments.
const MAX_CLIP_PAGES = 5;

// The clips viewers made of one VOD while it streamed, each placed in the VOD.
export async function vodClips(http: Http, auth: TwitchAuth, vodId: string): Promise<TwitchClips> {
  const videos = await helix(
    http,
    auth,
    `videos?id=${vodId}`,
    DataSchema(VideoSchema.extend({ user_id: z.string() })),
  );
  const vod = videos.data[0];
  if (!vod) {
    throw new TwitchError(`No Twitch VOD ${vodId}`);
  }
  const start = Date.parse(vod.created_at);
  const query = new URLSearchParams({
    broadcaster_id: vod.user_id,
    started_at: new Date(start).toISOString(),
    ended_at: new Date(start + parseDuration(vod.duration) * 1000).toISOString(),
    first: '100',
  });
  const clips: TwitchClips = [];
  for (let page = 0; page < MAX_CLIP_PAGES; page++) {
    const { data, pagination } = await helix(http, auth, `clips?${query}`, ClipsPageSchema);
    for (const clip of data) {
      if (clip.video_id === vodId && clip.vod_offset !== null) {
        const { vod_offset: offsetS, duration: durationS, view_count: views } = clip;
        clips.push({ offsetS, durationS, views, gameId: clip.game_id });
      }
    }
    if (!pagination.cursor) {
      break;
    }
    query.set('after', pagination.cursor);
  }
  return clips;
}
