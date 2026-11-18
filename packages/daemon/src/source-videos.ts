// Reading one source's new finished streams and its follower count, from YouTube, Twitch or Kick,
// with the login each needs (core/discovery). The discovery tick decides what to queue.
import {
  accessToken,
  channelToken,
  type FoundVideo,
  finishedKickVods,
  finishedVideos,
  finishedVods,
  kickFollowers,
  kickSlug,
  listChannels,
  pacificDay,
  readSecret,
  recordQuota,
  resolveChannelId,
  setSourceExternalId,
  sourceExternalId,
  type TwitchAuth,
  twitchFollowers,
  twitchLogin,
  twitchToken,
  twitchUserId,
  youtubeSubscribers,
} from '@snipster/core';
import { GoogleClientSchema, type Source, TwitchClientSchema } from '@snipster/shared';
import { raise, type WebDeps } from './alerts.ts';

// Streams older than this are left alone (a new source doesn't clip its whole back catalog).
const LOOKBACK_MS = 3 * 24 * 60 * 60_000;

export type Logins = {
  youtube: () => Promise<string | null>;
  twitch: () => Promise<TwitchAuth | null>;
};

// Twitch is read with the app saved in Channels (client credentials); null when there is none.
export async function twitchAuth(deps: Pick<WebDeps, 'db' | 'http'>): Promise<TwitchAuth | null> {
  const client = readSecret(deps.db, 'twitch', TwitchClientSchema);
  return client ? { clientId: client.clientId, token: await twitchToken(deps.http, client) } : null;
}

// YouTube is read with a connected channel's login (videos.list needs one); Twitch with the app.
export function logins(deps: WebDeps): Logins {
  let youtube: Promise<string | null> | undefined;
  let twitch: Promise<TwitchAuth | null> | undefined;
  const readYouTube = async () => {
    const client = readSecret(deps.db, 'google', GoogleClientSchema);
    const channel = listChannels(deps.db).find((c) => c.status === 'connected');
    const refresh = channel ? channelToken(deps.db, channel.niche) : null;
    return client && refresh ? accessToken(deps.http, client, refresh) : null;
  };
  return {
    youtube: () => (youtube ??= readYouTube()),
    twitch: () => (twitch ??= twitchAuth(deps)),
  };
}

// The source's channel or user id: looked up once from its link, then kept.
export async function externalId(
  deps: WebDeps,
  source: Source,
  resolve: () => Promise<string>,
): Promise<string> {
  const known = sourceExternalId(deps.db, source.id);
  if (known) {
    return known;
  }
  const id = await resolve();
  setSourceExternalId(deps.db, source.id, id);
  return id;
}

const spend = (deps: WebDeps, units: number) =>
  recordQuota(deps.db, pacificDay(deps.now()), { uploads: 0, units });

async function twitchVideos(deps: WebDeps, source: Source, auth: TwitchAuth, since: Date) {
  const login = twitchLogin(source.channelUrl ?? '');
  if (!login) {
    throw new Error(`${source.channelUrl} is not a Twitch channel link`);
  }
  const userId = await externalId(deps, source, () => twitchUserId(deps.http, auth, login));
  return finishedVods(deps.http, auth, { userId, since });
}

async function youtubeVideos(deps: WebDeps, source: Source, token: string, since: Date) {
  const channelId = await externalId(deps, source, async () => {
    const { id, units } = await resolveChannelId(deps.http, token, source.channelUrl ?? '');
    spend(deps, units);
    return id;
  });
  const { videos, units } = await finishedVideos(deps.http, token, { channelId, since });
  spend(deps, units);
  return videos;
}

const NO_TWITCH_APP = 'Add the Twitch app in Channels so Snipster can find new Twitch VODs.';
const NO_YOUTUBE_LOGIN =
  'Connect a YouTube channel first: Snipster reads YouTube sources with its login.';

export async function findVideos(
  deps: WebDeps,
  source: Source,
  login: Logins,
): Promise<FoundVideo[]> {
  const since = new Date(deps.now().getTime() - LOOKBACK_MS);
  const slug = kickSlug(source.channelUrl ?? '');
  if (slug) {
    return finishedKickVods(deps.http, { slug, since });
  }
  if (source.channelUrl?.includes('twitch.tv')) {
    const auth = await login.twitch();
    if (!auth) {
      raise(deps, 'discovery', NO_TWITCH_APP);
      return [];
    }
    return twitchVideos(deps, source, auth, since);
  }
  const token = await login.youtube();
  if (!token) {
    raise(deps, 'discovery', NO_YOUTUBE_LOGIN);
    return [];
  }
  return youtubeVideos(deps, source, token, since);
}

// Looked up after the source's videos, so its id is known and its login works.
export async function followersOf(deps: WebDeps, source: Source, login: Logins): Promise<number> {
  const slug = kickSlug(source.channelUrl ?? '');
  if (slug) {
    return kickFollowers(deps.http, slug);
  }
  const id = sourceExternalId(deps.db, source.id) ?? '';
  if (source.channelUrl?.includes('twitch.tv')) {
    const auth = await login.twitch();
    return auth ? twitchFollowers(deps.http, auth, id) : 0;
  }
  const token = await login.youtube();
  if (!token) {
    return 0;
  }
  const { subscribers, units } = await youtubeSubscribers(deps.http, token, id);
  spend(deps, units);
  return subscribers;
}
