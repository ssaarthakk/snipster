// Cutting live moments (15d): the strongest chat spike that has played out is cut from the rolling
// recording and queued as a live job. One live job per channel at a time, up to the channel's cap for
// the day; a moment that can't be cut yet waits while its recording lasts, and every one that is
// never cut is logged with the reason.
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { insertJob, listJobs, liveCutsSince, setLiveCut, type YtDlpContext } from '@snipster/core';
import type { Source, Status } from '@snipster/shared';
import type { WebDeps } from './alerts.ts';
import { cutSegments, errorText, KEEP_MS } from './live-record.ts';
import { dataDir } from './paths.ts';

export type LiveDeps = WebDeps & { readonly wake: () => void; readonly ytDlp: YtDlpContext };

const SECOND = 1000;
export const BEFORE_MS = 90 * SECOND;
const AFTER_MS = 45 * SECOND;
// Segments are flushed every 10 s, so a cut waits a little past the moment's end.
const SETTLE_MS = 20 * SECOND;
// Live cuts per channel each local day (a failed one doesn't count). Each takes the runner about
// ten minutes, so a channel rarely gets near it in one stream.
const CUTS_PER_DAY = 20;

export const liveRoot = () => join(dataDir(), 'live');
export const liveDir = (sourceId: string) => join(liveRoot(), sourceId);
// Every cut, in a folder named by its moment's time (epoch ms).
export const CUTS_FOLDER = 'cuts';
export const cutsRoot = () => join(liveRoot(), CUTS_FOLDER);

// A moment logged and not cut yet: its id, wall time (epoch ms) and how hard chat spiked.
export type Pending = { readonly id: number; readonly at: number; readonly ratio: number };

// `gone`: moments whose opening has left the rolling recording. `best`: of the others, the strongest
// one that has played out, or null.
export function triage(pending: readonly Pending[], nowMs: number) {
  const gone = pending.filter((m) => m.at - BEFORE_MS < nowMs - KEEP_MS);
  const ready = pending.filter((m) => !gone.includes(m) && nowMs >= m.at + AFTER_MS + SETTLE_MS);
  const best = ready.reduce<Pending | null>(
    (top, m) => (top && top.ratio >= m.ratio ? top : m),
    null,
  );
  return { gone, best };
}

// What cutting needs of a stream's watch (live-watch.ts).
export type CutWatch = {
  readonly title: string;
  pending: Pending[];
  // Why the channel cut nothing at the last look (logged when it changes), or null.
  blocked: string | null;
  cuts: number;
};

const startOfDay = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

const IN_QUEUE: readonly Status[] = ['pending', 'running', 'waiting_for_quota'];

// Why the channel cuts nothing now, or null. One live job per channel at a time: the next spike is
// then picked when the runner is free for it, so it is the strongest of all that waited.
function blockReason(deps: LiveDeps, sourceId: string): string | null {
  const queued = listJobs(deps.db).some(
    (j) => j.origin === 'live' && j.sourceId === sourceId && IN_QUEUE.includes(j.status),
  );
  if (queued) {
    return 'its last cut is still in the queue';
  }
  const cuts = liveCutsSince(deps.db, sourceId, startOfDay(deps.now()));
  return cuts >= CUTS_PER_DAY ? `today’s ${CUTS_PER_DAY} cuts are used` : null;
}

// Windows refuses these in file names; a title can be long.
const fileTitle = (title: string) =>
  title
    .replace(/[<>:"/\\|?*]/g, '')
    .trim()
    .slice(0, 80);

// Cuts the moment and queues its job; or says why there is no usable cut (nothing is queued then).
async function cutMoment(deps: LiveDeps, source: Source, watch: CutWatch, moment: Pending) {
  // Named after the stream: the job reads its title from the file name (steps/metadata.ts).
  const dir = join(cutsRoot(), String(moment.at));
  await mkdir(dir, { recursive: true });
  const out = join(dir, `${fileTitle(watch.title) || source.name}.mp4`);
  const span = { fromMs: moment.at - BEFORE_MS, toMs: moment.at + AFTER_MS };
  // A cut that throws (ffmpeg on a damaged segment) would throw again next minute, and as the
  // strongest moment it would hold up every other one: it is given up like any unusable cut.
  const cut = await cutSegments(deps.ytDlp, liveDir(source.id), span, out).catch(
    (error: unknown) => ({ fault: errorText(error) }),
  );
  if ('fault' in cut) {
    await rm(dir, { recursive: true, force: true });
    return cut.fault;
  }
  const job = insertJob(deps.db, {
    id: crypto.randomUUID(),
    url: out,
    sourceId: source.id,
    origin: 'live',
  });
  setLiveCut(deps.db, moment.id, job.id, cut.cutStart);
  watch.cuts += 1;
  deps.wake();
  return null;
}

const spike = (m: Pending) =>
  `the ×${m.ratio.toFixed(1)} spike at ${new Date(m.at).toLocaleTimeString()}`;

// Each minute, per recorded stream: moments past their recording are dropped (and logged); then,
// unless the channel is blocked, the strongest ready moment is cut.
export async function cutReady(deps: LiveDeps, source: Source, watch: CutWatch): Promise<void> {
  const log = (text: string) => deps.ytDlp.log(`live ${source.name}: ${text}`);
  const { gone, best } = triage(watch.pending, deps.now().getTime());
  const blocked = blockReason(deps, source.id);
  for (const moment of gone) {
    log(`${spike(moment)} was not cut: ${blocked ?? 'its recording aged out first'}`);
  }
  watch.pending = watch.pending.filter((m) => !gone.includes(m));
  if (blocked && blocked !== watch.blocked) {
    log(`cuts wait: ${blocked}`);
  }
  watch.blocked = blocked;
  if (blocked || !best) {
    return;
  }
  const fault = await cutMoment(deps, source, watch, best);
  watch.pending = watch.pending.filter((m) => m !== best);
  if (fault) {
    log(`${spike(best)} was not cut: ${fault}`);
  }
}
