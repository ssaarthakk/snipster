// The poster (product-plan §6 S12, Phase 7), run every few minutes by the daemon:
// 1. a post whose slot passed before it was uploaded moves to its channel's next free slot;
// 2. new gate-passed Shorts fill the free slots of today and tomorrow (posting/plan.ts);
// 3. uploads are checked: processed, published, rejected, or kept private (no API audit yet);
// 4. posts due within a day are uploaded, private with their slot as publishAt.
import type { DatabaseSync } from 'node:sqlite';
import {
  deletePost,
  type Existing,
  freeSlots,
  type Http,
  insertPost,
  LEAD_MS,
  listChannels,
  listPosts,
  planPosts,
  readSecret,
  readSettings,
  updatePost,
  waitingShorts,
} from '@snipster/core';
import { type DaemonEvent, GoogleClientSchema, type Job } from '@snipster/shared';
import { uploadDue, verifyUploaded } from './poster-upload.ts';
import { gatherShorts, type ShortInfo, shortKey } from './posting-data.ts';

export type PosterDeps = {
  readonly db: DatabaseSync;
  readonly http: Http;
  readonly jobDir: (job: Job) => string;
  readonly now: () => Date;
  // The time zone of the posting slots (the PC's own in production).
  readonly tz: string;
  readonly wait: (ms: number) => Promise<void>;
  readonly publish: (event: DaemonEvent) => void;
};

const EARLY_DAYS = 14;
// How far ahead a post whose slot passed looks for a free one (the plan itself fills only 2 days).
const MISSED_DAYS = 7;

const existing = (shorts: ReadonlyMap<string, ShortInfo>, db: DatabaseSync): Existing[] =>
  listPosts(db).map((post) => {
    const short = shorts.get(shortKey(post.jobId, post.nn));
    const format = short?.format ?? 'single';
    return {
      ...post,
      sourceId: short?.sourceId ?? null,
      spans: short?.spans ?? [],
      format,
      live: short?.live ?? false,
      startedAt: short?.startedAt ?? null,
    };
  });

// What planning reads and writes: no YouTube calls.
type PlanDeps = Pick<PosterDeps, 'db' | 'jobDir' | 'now' | 'tz'>;

// Channels that can take posts now: connected, and not waiting out YouTube's upload limit.
const openChannels = (deps: PlanDeps) =>
  new Set(
    listChannels(deps.db)
      .filter((c) => c.status === 'connected')
      .filter((c) => !c.pausedUntil || Date.parse(c.pausedUntil) <= deps.now().getTime())
      .map((c) => c.niche),
  );

// Posts not uploaded yet whose slot passed (or is too close to upload in time) move to their
// channel's next free slot. With none free they wait: an upload never gets a past publish time.
function respaceMissed(deps: PosterDeps, shorts: ReadonlyMap<string, ShortInfo>, slots: string[]) {
  const now = deps.now();
  const missed = listPosts(deps.db).filter(
    (p) =>
      (p.state === 'scheduled' || p.state === 'uploading') &&
      !p.videoId &&
      Date.parse(p.slotAt) < now.getTime() + LEAD_MS,
  );
  for (const post of missed) {
    const input = { slots, now, tz: deps.tz, niche: post.niche, days: MISSED_DAYS };
    const [next] = freeSlots({ ...input, existing: existing(shorts, deps.db) });
    if (next) {
      updatePost(deps.db, post.id, { slotAt: next });
    }
  }
  return missed.length > 0;
}

const planBase = (deps: PlanDeps) => {
  const { posting, autonomy, live } = readSettings(deps.db);
  const now = deps.now();
  return {
    slots: posting.slots,
    mix: autonomy.formatMix,
    livePerDay: live.perDay,
    channels: openChannels(deps),
    now,
    tz: deps.tz,
  };
};

function planNew(deps: PlanDeps, shorts: ReadonlyMap<string, ShortInfo>, days?: number) {
  const planned = planPosts({
    ...planBase(deps),
    candidates: [...shorts.values()],
    existing: existing(shorts, deps.db),
    ...(days ? { days } : {}),
  });
  for (const post of planned) {
    insertPost(deps.db, post);
  }
  return planned.length;
}

// Posts › "waiting for a slot": cleared Shorts the plan's days had no room for, per channel.
export async function waitingCount(deps: PlanDeps): Promise<Record<string, number>> {
  const shorts = await gatherShorts(deps.db, deps.jobDir);
  const waiting = waitingShorts({
    candidates: [...shorts.values()],
    existing: existing(shorts, deps.db),
    channels: openChannels(deps),
  });
  const counts: Record<string, number> = {};
  for (const short of waiting) {
    counts[short.niche] = (counts[short.niche] ?? 0) + 1;
  }
  return counts;
}

// Posts › "Schedule them": the waiting Shorts take the free slots up to two weeks out, as with
// uploadEarly, once. They upload a day before their slot as usual.
export async function scheduleWaiting(deps: PlanDeps): Promise<number> {
  return planNew(deps, await gatherShorts(deps.db, deps.jobDir), EARLY_DAYS);
}

// Review › Approved "Schedule" on one Short: its channel's next free slot up to two weeks out.
// A cancelled post of it is replaced only once a slot is found, so a Short with no free slot
// stays cancelled instead of falling back into the automatic plan. An active post is kept.
export async function scheduleShort(deps: PlanDeps, jobId: string, nn: string) {
  const shorts = await gatherShorts(deps.db, deps.jobDir);
  const short = shorts.get(shortKey(jobId, nn));
  const all = existing(shorts, deps.db);
  const mine = all.filter((p) => p.jobId === jobId && p.nn === nn);
  const active = mine.find((p) => p.state !== 'cancelled');
  if (!short || active) {
    return active?.slotAt ?? null;
  }
  const [planned] = planPosts({
    ...planBase(deps),
    candidates: [short],
    existing: all.filter((p) => !mine.includes(p)),
    days: EARLY_DAYS,
  });
  if (!planned) {
    return null;
  }
  for (const post of listPosts(deps.db).filter((p) => p.jobId === jobId && p.nn === nn)) {
    deletePost(deps.db, post.id);
  }
  insertPost(deps.db, planned);
  return planned.slotAt;
}

export async function postingTick(deps: PosterDeps): Promise<void> {
  const { posting } = readSettings(deps.db);
  const client = readSecret(deps.db, 'google', GoogleClientSchema);
  if (posting.paused || !client) {
    return;
  }
  const shorts = await gatherShorts(deps.db, deps.jobDir);
  const moved = respaceMissed(deps, shorts, posting.slots);
  // Uploading everything at once (Settings › Posting): fill two weeks of slots, not two days.
  const added = planNew(deps, shorts, posting.uploadEarly ? EARLY_DAYS : undefined) > 0;
  if (moved || added) {
    deps.publish({ type: 'changed', what: 'posts' });
  }
  await verifyUploaded(deps, client);
  await uploadDue(deps, client, shorts);
}
