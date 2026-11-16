// Autonomous mode (product-plan §10 Sources): every few hours (Settings), each allowed source
// (YouTube, Twitch, Kick) is checked for new finished streams; each becomes an automatic job that
// runs in the nightly window. Focus-game streams go first, then those likeliest to get views
// (core/discovery/order.ts). Sources that are not allowed are never checked, no exceptions.
import { randomUUID } from 'node:crypto';
import {
  type Creator,
  type Focus,
  type FoundStream,
  type FoundVideo,
  type Http,
  insertJob,
  inWindow,
  isFocus,
  jobForUrl,
  listJobs,
  listPostStats,
  listPosts,
  listSources,
  orderFound,
  pendingAutoJobs,
  readSettings,
  twitchGameId,
  twitchVodId,
  vodClips,
} from '@snipster/core';
import type { FocusGame, Source } from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';
import { findVideos, followersOf, type Logins, logins } from './source-videos.ts';

export type DiscoveryDeps = Notify & {
  readonly http: Http;
  readonly wake: () => void;
  // The nightly window's time zone (the PC's own in production).
  readonly tz: string;
};

// `only`: other games' streams are dropped, once a focus game is set.
type FocusRule = Focus & { readonly only: boolean };

// The focus game's Twitch id, looked up once per check.
async function focusOf(deps: DiscoveryDeps, login: Logins, game: FocusGame): Promise<FocusRule> {
  const auth = game.twitchName ? await login.twitch() : null;
  const gameId = auth ? await twitchGameId(deps.http, auth, game.twitchName) : null;
  if (auth && !gameId) {
    raise(
      deps,
      'discovery',
      `Twitch has no game named "${game.twitchName}". Check the focus game in Settings › Automation.`,
    );
  }
  const only = game.only && Boolean(game.twitchName || game.titleWords.length);
  return { titleWords: game.titleWords, gameId, only };
}

// A Twitch VOD's clips say which game chat saw; they're read only while a focus game is set.
async function withFocus(
  deps: DiscoveryDeps,
  videos: readonly FoundVideo[],
  focus: FocusRule,
  login: Logins,
): Promise<FoundStream[]> {
  const marked: FoundStream[] = [];
  for (const video of videos) {
    const vodId = twitchVodId(video.url);
    const auth = focus.gameId && vodId ? await login.twitch() : null;
    const clips = auth && vodId ? await vodClips(deps.http, auth, vodId) : [];
    const inFocus = isFocus(video.title, clips, focus);
    if (inFocus || !focus.only) {
      marked.push({ ...video, focus: inFocus });
    }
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
