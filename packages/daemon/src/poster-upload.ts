// The poster's YouTube side: checking uploads, and uploading the posts due within a day. Every call
// is counted in the quota ledger; Google's answers decide what happens to a post or a channel.
import { existsSync, statSync } from 'node:fs';
import {
  AuthExpiredError,
  accessToken,
  channelFor,
  channelToken,
  findUploadByRef,
  getPost,
  getSource,
  isShort,
  LEAD_MS,
  listDecisions,
  listPosts,
  myChannel,
  pacificDay,
  QuotaExceededError,
  quotaUsed,
  readSettings,
  recordQuota,
  setChannelStatus,
  UploadLimitError,
  updatePost,
  uploadVideo,
  type VideoState,
  videoResource,
  videoState,
} from '@snipster/core';
import type { GoogleClient, Post } from '@snipster/shared';
import { type Notify, raise, type WebDeps } from './alerts.ts';
import type { PosterDeps } from './poster.ts';
import { type ShortInfo, shortKey } from './posting-data.ts';

const DAY_MS = 24 * 60 * 60_000;
// Uploaded a day ahead: YouTube publishes it at its slot even if this PC is off then.
const UPLOAD_AHEAD_MS = DAY_MS;
const UPLOADS_PER_DAY = 100;
const UNITS_PER_DAY = 10_000;
const MAX_ATTEMPTS = 3;

const spend = (deps: PosterDeps, units: number, uploads = 0) =>
  recordQuota(deps.db, pacificDay(deps.now()), { uploads, units });

function quotaLeft(deps: PosterDeps) {
  const used = quotaUsed(deps.db, pacificDay(deps.now()));
  return { uploads: UPLOADS_PER_DAY - used.uploads, units: UNITS_PER_DAY - used.units };
}

const changed = (deps: Notify, what: 'posts' | 'channels') =>
  deps.publish({ type: 'changed', what });

async function freshToken(deps: WebDeps, client: GoogleClient, niche: string) {
  const refresh = channelToken(deps.db, niche);
  if (!refresh) {
    return null;
  }
  try {
    return await accessToken(deps.http, client, refresh);
  } catch (error) {
    if (error instanceof AuthExpiredError) {
      setChannelStatus(deps.db, niche, { status: 'needs_reconnect' });
      changed(deps, 'channels');
      raise(
        deps,
        'reconnect',
        `Reconnect the ${niche} YouTube channel: Google no longer accepts its login. Posting to it is paused.`,
      );
    }
    // Offline or Google is down: try again next time.
    return null;
  }
}

// One access token per channel per run; null when the channel can't be used now.
export function tokens(deps: WebDeps, client: GoogleClient) {
  const cache = new Map<string, Promise<string | null>>();
  return (niche: string) => {
    const known = cache.get(niche) ?? freshToken(deps, client, niche);
    cache.set(niche, known);
    return known;
  };
}

async function applyState(deps: PosterDeps, post: Post, video: VideoState) {
  if (video.state === 'published') {
    const short = await isShort(deps.http, post.videoId ?? '').catch(() => null);
    updatePost(deps.db, post.id, { state: 'published', isShort: short });
  } else if (video.state === 'locked') {
    updatePost(deps.db, post.id, { state: 'manual' });
    raise(
      deps,
      'studio',
      `“${post.title}” stayed private: publish it in YouTube Studio. Uploads stay private until Google's API audit of your project passes.`,
    );
  } else if (video.state === 'rejected' || video.state === 'missing') {
    const reason =
      video.state === 'rejected' ? `YouTube rejected it: ${video.reason}` : 'deleted on YouTube';
    updatePost(deps.db, post.id, { state: 'failed', error: reason });
    raise(deps, 'rejected', `“${post.title}” failed on YouTube (${reason}).`);
  } else {
    return;
  }
  changed(deps, 'posts');
}

// Offline or a Google hiccup: logged, and the next run checks again. A used-up quota stops checks.
async function checkOne(deps: PosterDeps, post: Post, access: string): Promise<boolean> {
  try {
    const video = await videoState(deps.http, access, post.videoId ?? '');
    spend(deps, 1);
    await applyState(deps, post, video);
    return true;
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      spend(deps, Math.max(0, quotaLeft(deps).units));
      return false;
    }
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`poster: checking ${post.videoId} failed: ${message}
`);
    return true;
  }
}

export async function verifyUploaded(deps: PosterDeps, client: GoogleClient): Promise<void> {
  const token = tokens(deps, client);
  for (const post of listPosts(deps.db).filter((p) => p.state === 'uploaded' && p.videoId)) {
    if (quotaLeft(deps).units <= 0) {
      return;
    }
    const access = await token(post.niche);
    if (access && !(await checkOne(deps, post, access))) {
      return;
    }
  }
}

// An earlier try whose answer was lost may have uploaded it: look for its ref first.
async function adoptLost(deps: PosterDeps, post: Post, access: string): Promise<boolean> {
  const channel = await myChannel(deps.http, access);
  const found = await findUploadByRef(deps.http, access, channel.uploads, post.ref);
  spend(deps, 2);
  if (found) {
    updatePost(deps.db, post.id, { state: 'uploaded', videoId: found, error: null });
  }
  return found !== null;
}

type Outcome = 'ok' | 'stop' | 'skip-channel';

function uploadFailed(deps: PosterDeps, post: Post, error: unknown): Outcome {
  if (error instanceof QuotaExceededError) {
    spend(deps, 0, Math.max(0, quotaLeft(deps).uploads));
    updatePost(deps.db, post.id, { state: 'scheduled' });
    raise(
      deps,
      'quota',
      'YouTube’s daily upload quota is used up; posting continues after midnight Pacific time.',
    );
    return 'stop';
  }
  if (error instanceof UploadLimitError) {
    const pausedUntil = new Date(deps.now().getTime() + DAY_MS).toISOString();
    setChannelStatus(deps.db, post.niche, { pausedUntil });
    updatePost(deps.db, post.id, { state: 'scheduled' });
    raise(
      deps,
      'upload-limit',
      `The ${post.niche} channel reached YouTube’s upload limit; posting to it waits a day.`,
    );
    return 'skip-channel';
  }
  const message = error instanceof Error ? error.message : String(error);
  const failed = post.attempts + 1 >= MAX_ATTEMPTS;
  updatePost(deps.db, post.id, { state: failed ? 'failed' : 'scheduled', error: message });
  if (failed) {
    raise(
      deps,
      'upload-failed',
      `Uploading “${post.title}” failed ${MAX_ATTEMPTS} times: ${message}`,
    );
  }
  return 'ok';
}

// Why a post can no longer go out, read fresh (it may have changed while other posts uploaded):
// its source's posting was turned off, you rejected it, or its video is gone.
function blocker(deps: PosterDeps, short: ShortInfo | undefined): string | null {
  if (!short || !existsSync(short.file)) {
    return 'its video is gone';
  }
  if (!(short.sourceId && getSource(deps.db, short.sourceId)?.post)) {
    return 'its source no longer posts to YouTube';
  }
  const decision = listDecisions(deps.db).get(shortKey(short.jobId, short.nn));
  return decision === 'rejected' ? 'you rejected it' : null;
}

async function uploadOne(
  deps: PosterDeps,
  post: Post,
  short: ShortInfo | undefined,
  token: (niche: string) => Promise<string | null>,
): Promise<Outcome> {
  const blocked = blocker(deps, short);
  if (blocked || !short) {
    updatePost(deps.db, post.id, { state: 'cancelled', error: blocked });
    return 'ok';
  }
  if (quotaLeft(deps).uploads <= 0) {
    return 'stop';
  }
  const access =
    channelFor(deps.db, post.niche)?.status === 'connected' ? await token(post.niche) : null;
  if (!access) {
    return 'skip-channel';
  }
  try {
    // Looking for a lost upload costs 2 units; with fewer left, wait for the quota day to reset.
    if (post.attempts > 0 && quotaLeft(deps).units < 2) {
      return 'stop';
    }
    if (post.attempts > 0 && (await adoptLost(deps, post, access))) {
      return 'ok';
    }
    updatePost(deps.db, post.id, { state: 'uploading', attempts: post.attempts + 1 });
    const text = { meta: short.meta, credit: short.credit, ref: post.ref, publishAt: post.slotAt };
    const video = {
      file: short.file,
      size: statSync(short.file).size,
      resource: videoResource(text),
    };
    const videoId = await uploadVideo(deps.http, access, video, deps.wait);
    spend(deps, 0, 1);
    updatePost(deps.db, post.id, { state: 'uploaded', videoId, error: null });
    return 'ok';
  } catch (error) {
    return uploadFailed(deps, post, error);
  }
}

export async function uploadDue(
  deps: PosterDeps,
  client: GoogleClient,
  shorts: ReadonlyMap<string, ShortInfo>,
): Promise<void> {
  const token = tokens(deps, client);
  const skipped = new Set<string>();
  // Uploading everything at once (Settings › Posting) leaves nothing for later.
  const early = readSettings(deps.db).posting.uploadEarly;
  const horizon = early ? Number.POSITIVE_INFINITY : deps.now().getTime() + UPLOAD_AHEAD_MS;
  const due = listPosts(deps.db).filter(
    (p) => (p.state === 'scheduled' || p.state === 'uploading') && Date.parse(p.slotAt) <= horizon,
  );
  for (const listed of due) {
    // Re-read: you may have paused posting or cancelled this post while others uploaded.
    const post = getPost(deps.db, listed.id);
    if (readSettings(deps.db).posting.paused) {
      return;
    }
    const open = post.state === 'scheduled' || post.state === 'uploading';
    const inTime = Date.parse(post.slotAt) >= deps.now().getTime() + LEAD_MS;
    if (!open || !inTime || skipped.has(post.niche)) {
      continue;
    }
    const outcome = await uploadOne(deps, post, shorts.get(shortKey(post.jobId, post.nn)), token);
    changed(deps, 'posts');
    if (outcome === 'stop') {
      return;
    }
    if (outcome === 'skip-channel') {
      skipped.add(post.niche);
    }
  }
}
