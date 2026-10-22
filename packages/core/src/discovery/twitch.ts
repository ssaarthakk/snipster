// New finished VODs on a Twitch source (product-plan §10 Sources), through Helix with an app token
// (client credentials: no user login). While the channel is live, its newest VOD is still being
// recorded, so it waits until the stream ends.
import type { TwitchClient } from '@snipster/shared';
import { z } from 'zod';
import { TwitchError } from '../errors.ts';
import type { Http } from '../http.ts';
import { type FoundVideo, MIN_DURATION_S, parseDuration } from './youtube.ts';

const HELIX = 'https://api.twitch.tv/helix';

export type TwitchAuth = { readonly clientId: string; readonly token: string };

// "https://www.twitch.tv/xqc" → "xqc" (a VOD or clip URL is not a channel).
export const twitchLogin = (url: string) =>
  /twitch\.tv\/([A-Za-z0-9_]{3,25})\/?$/.exec(url)?.[1]?.toLowerCase() ?? null;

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

const VideoSchema = z.object({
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
