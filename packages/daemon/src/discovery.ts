// Autonomous mode (product-plan §10 Sources): every few hours (Settings), each allowed source is
// checked for new finished streams; each becomes a job found automatically, which runs in the
// nightly window.
// Sources that are not allowed are never checked, no exceptions.
import { randomUUID } from 'node:crypto';
import {
  accessToken,
  channelToken,
  type FoundVideo,
  finishedVideos,
  finishedVods,
  type Http,
  insertJob,
  inWindow,
  jobForUrl,
  listChannels,
  listSources,
  pacificDay,
  pendingAutoJobs,
  readSecret,
  readSettings,
  recordQuota,
  resolveChannelId,
  setSourceExternalId,
  sourceExternalId,
  type TwitchAuth,
  twitchLogin,
  twitchToken,
  twitchUserId,
} from '@snipster/core';
import { GoogleClientSchema, type Source, TwitchClientSchema } from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';

// Streams older than this are left alone (a new source doesn't clip its whole back catalog).
const LOOKBACK_MS = 3 * 24 * 60 * 60_000;

export type DiscoveryDeps = Notify & {
  readonly http: Http;
  readonly wake: () => void;
  // The nightly window's time zone (the PC's own in production).
  readonly tz: string;
};

type Logins = { youtube: () => Promise<string | null>; twitch: () => Promise<TwitchAuth | null> };

// YouTube is read with a connected channel's login (videos.list needs one); Twitch with the app.
function logins(deps: DiscoveryDeps): Logins {
  let youtube: Promise<string | null> | undefined;
  let twitch: Promise<TwitchAuth | null> | undefined;
  const readYouTube = async () => {
    const client = readSecret(deps.db, 'google', GoogleClientSchema);
    const channel = listChannels(deps.db).find((c) => c.status === 'connected');
    const refresh = channel ? channelToken(deps.db, channel.niche) : null;
    return client && refresh ? accessToken(deps.http, client, refresh) : null;
  };
  const readTwitch = async () => {
    const client = readSecret(deps.db, 'twitch', TwitchClientSchema);
    return client
      ? { clientId: client.clientId, token: await twitchToken(deps.http, client) }
      : null;
  };
  return {
    youtube: () => (youtube ??= readYouTube()),
    twitch: () => (twitch ??= readTwitch()),
  };
}

// The source's channel or user id: looked up once from its link, then kept.
async function externalId(
  deps: DiscoveryDeps,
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

const spend = (deps: DiscoveryDeps, units: number) =>
  recordQuota(deps.db, pacificDay(deps.now()), { uploads: 0, units });

async function twitchVideos(deps: DiscoveryDeps, source: Source, auth: TwitchAuth, since: Date) {
  const login = twitchLogin(source.channelUrl ?? '');
  if (!login) {
    throw new Error(`${source.channelUrl} is not a Twitch channel link`);
  }
  const userId = await externalId(deps, source, () => twitchUserId(deps.http, auth, login));
  return finishedVods(deps.http, auth, { userId, since });
}

async function youtubeVideos(deps: DiscoveryDeps, source: Source, token: string, since: Date) {
  const channelId = await externalId(deps, source, async () => {
    const { id, units } = await resolveChannelId(deps.http, token, source.channelUrl ?? '');
    spend(deps, units);
    return id;
  });
  const { videos, units } = await finishedVideos(deps.http, token, { channelId, since });
  spend(deps, units);
  return videos;
}

async function findVideos(
  deps: DiscoveryDeps,
  source: Source,
  login: Logins,
): Promise<FoundVideo[]> {
  const since = new Date(deps.now().getTime() - LOOKBACK_MS);
  if (source.channelUrl?.includes('twitch.tv')) {
    const auth = await login.twitch();
    if (!auth) {
      raise(
        deps,
        'discovery',
        'Add the Twitch app in Channels so Snipster can find new Twitch VODs.',
      );
      return [];
    }
    return twitchVideos(deps, source, auth, since);
  }
  const token = await login.youtube();
  if (!token) {
    raise(
      deps,
      'discovery',
      'Connect a YouTube channel first: Snipster reads YouTube sources with its login.',
    );
    return [];
  }
  return youtubeVideos(deps, source, token, since);
}

type Found = { readonly source: Source; readonly videos: FoundVideo[] };

// Each allowed source's new videos (not queued before). Sources that can't be read are skipped and
// named in one alert per check (not one each); the others still count.
async function findAll(deps: DiscoveryDeps, sources: readonly Source[]): Promise<Found[]> {
  const login = logins(deps);
  const found: Found[] = [];
  const unread: string[] = [];
  for (const source of sources) {
    try {
      const videos = await findVideos(deps, source, login);
      found.push({ source, videos: videos.filter((v) => !jobForUrl(deps.db, v.url)) });
    } catch (error) {
      unread.push(`${source.name} (${error instanceof Error ? error.message : String(error)})`);
    }
  }
  if (unread.length) {
    const count = unread.length === 1 ? '1 source' : `${unread.length} sources`;
    raise(deps, 'discovery', `Couldn't check ${count} for new streams: ${unread.join('; ')}`);
  }
  return found;
}

// The newest video of each creator first, then each one's next newest, and so on: one busy
// creator can't take the whole night.
function freshestFirst(found: readonly Found[]) {
  return found
    .flatMap(({ source, videos }) =>
      [...videos]
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
        .map((video, rank) => ({ source, video, rank })),
    )
    .sort((a, b) => a.rank - b.rank || b.video.publishedAt.localeCompare(a.video.publishedAt));
}

// At most a night's worth of found streams per channel waits in the queue, and nothing is added
// while the nightly window is open, so each night clips at most `jobsPerNight` streams per channel.
export async function discoveryTick(deps: DiscoveryDeps): Promise<void> {
  const { autonomy } = readSettings(deps.db);
  const now = deps.now();
  if (!autonomy.enabled || inWindow(now, autonomy.windowStart, autonomy.windowEnd, deps.tz)) {
    return;
  }
  const pending = pendingAutoJobs(deps.db);
  const room = (niche: string) => autonomy.jobsPerNight - (pending.get(niche) ?? 0);
  // An "Other" source has no channel to check; a full channel's sources wait for tomorrow.
  const sources = listSources(deps.db).filter(
    (s) => s.allowed && s.channelUrl && room(s.niche) > 0,
  );
  if (!sources.length) {
    return;
  }
  const found = Map.groupBy(await findAll(deps, sources), (f) => f.source.niche);
  const chosen = [...found].flatMap(([niche, list]) => freshestFirst(list).slice(0, room(niche)));
  for (const { source, video } of chosen) {
    const job = insertJob(deps.db, {
      id: randomUUID(),
      url: video.url,
      sourceId: source.id,
      origin: 'auto',
    });
    deps.publish({ type: 'job', job });
  }
  if (chosen.length) {
    deps.wake();
  }
}
