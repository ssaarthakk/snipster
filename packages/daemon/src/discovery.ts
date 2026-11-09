// Autonomous mode (product-plan §10 Sources): every few hours (Settings), each allowed source is
// checked for new finished streams; each becomes a job found automatically, which runs in the
// nightly window. Streams of the focus game go first, then those most likely to get views
// (core/discovery/order.ts).
// Sources that are not allowed are never checked, no exceptions.
import { randomUUID } from 'node:crypto';
import {
  accessToken,
  type Creator,
  channelToken,
  type Focus,
  type FoundStream,
  type FoundVideo,
  finishedVideos,
  finishedVods,
  type Http,
  insertJob,
  inWindow,
  isFocus,
  jobForUrl,
  listChannels,
  listJobs,
  listPostStats,
  listPosts,
  listSources,
  orderFound,
  pacificDay,
  pendingAutoJobs,
  readSecret,
  readSettings,
  recordQuota,
  resolveChannelId,
  setSourceExternalId,
  sourceExternalId,
  type TwitchAuth,
  twitchFollowers,
  twitchGameId,
  twitchLogin,
  twitchToken,
  twitchUserId,
  twitchVodId,
  vodClips,
  youtubeSubscribers,
} from '@snipster/core';
import {
  type FocusGame,
  GoogleClientSchema,
  type Source,
  TwitchClientSchema,
} from '@snipster/shared';
import { type Notify, raise, type WebDeps } from './alerts.ts';

// Streams older than this are left alone (a new source doesn't clip its whole back catalog).
const LOOKBACK_MS = 3 * 24 * 60 * 60_000;

export type DiscoveryDeps = Notify & {
  readonly http: Http;
  readonly wake: () => void;
  // The nightly window's time zone (the PC's own in production).
  readonly tz: string;
};

type Logins = { youtube: () => Promise<string | null>; twitch: () => Promise<TwitchAuth | null> };

// Twitch is read with the app saved in Channels (client credentials); null when there is none.
export async function twitchAuth(deps: Pick<WebDeps, 'db' | 'http'>): Promise<TwitchAuth | null> {
  const client = readSecret(deps.db, 'twitch', TwitchClientSchema);
  return client ? { clientId: client.clientId, token: await twitchToken(deps.http, client) } : null;
}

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
  return {
    youtube: () => (youtube ??= readYouTube()),
    twitch: () => (twitch ??= twitchAuth(deps)),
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

// Looked up after the source's videos, so its id is known and its login works.
async function followersOf(deps: DiscoveryDeps, source: Source, login: Logins): Promise<number> {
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

// The focus game's Twitch id, looked up once per check.
async function focusOf(deps: DiscoveryDeps, login: Logins, game: FocusGame): Promise<Focus> {
  const auth = game.twitchName ? await login.twitch() : null;
  const gameId = auth ? await twitchGameId(deps.http, auth, game.twitchName) : null;
  if (auth && !gameId) {
    raise(
      deps,
      'discovery',
      `Twitch has no game named "${game.twitchName}". Check the focus game in Settings › Automation.`,
    );
  }
  return { titleWords: game.titleWords, gameId };
}

// A Twitch VOD's clips say which game chat saw; they're read only while a focus game is set.
async function withFocus(
  deps: DiscoveryDeps,
  videos: readonly FoundVideo[],
  focus: Focus,
  login: Logins,
): Promise<FoundStream[]> {
  const marked: FoundStream[] = [];
  for (const video of videos) {
    const vodId = twitchVodId(video.url);
    const auth = focus.gameId && vodId ? await login.twitch() : null;
    const clips = auth && vodId ? await vodClips(deps.http, auth, vodId) : [];
    marked.push({ ...video, focus: isFocus(video.title, clips, focus) });
  }
  return marked;
}

// The sources that have had a job, and each source's posted Shorts' latest view counts.
function history(deps: DiscoveryDeps) {
  const jobs = listJobs(deps.db);
  const sourceOf = new Map(jobs.map((job) => [job.id, job.sourceId]));
  const stats = listPostStats(deps.db);
  const shorts = listPosts(deps.db).flatMap((post) => {
    const sourceId = sourceOf.get(post.jobId);
    const views = stats.get(post.id)?.views;
    return post.state === 'published' && sourceId && views !== undefined
      ? [{ sourceId, views }]
      : [];
  });
  const views = Map.groupBy(shorts, (short) => short.sourceId);
  const clipped = new Set(jobs.map((job) => job.sourceId));
  return (source: Source) => ({
    clipped: clipped.has(source.id),
    views: (views.get(source.id) ?? []).map((short) => short.views),
  });
}

type Found = { readonly source: Source; readonly videos: FoundStream[]; readonly creator: Creator };

// Each allowed source's new videos (not queued before), and followers for a creator never clipped.
// Sources that can't be read are skipped and named in one alert per check (not one each); the
// others still count.
async function findAll(
  deps: DiscoveryDeps,
  sources: readonly Source[],
  game: FocusGame,
): Promise<Found[]> {
  const login = logins(deps);
  const focus = await focusOf(deps, login, game);
  const pastOf = history(deps);
  const found: Found[] = [];
  const unread: string[] = [];
  for (const source of sources) {
    try {
      const fresh = (await findVideos(deps, source, login)).filter(
        (v) => !jobForUrl(deps.db, v.url),
      );
      const videos = await withFocus(deps, fresh, focus, login);
      const past = pastOf(source);
      const followers =
        !past.clipped && videos.length ? await followersOf(deps, source, login) : null;
      found.push({ source, videos, creator: { ...past, followers } });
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
  const found = Map.groupBy(
    await findAll(deps, sources, autonomy.focusGame),
    (f) => f.source.niche,
  );
  const chosen = [...found].flatMap(([niche, list]) => orderFound(list).slice(0, room(niche)));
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
