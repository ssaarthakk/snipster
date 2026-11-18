// The live watcher (15c, 15d). Each minute: which allowed sources stream the focus game live now;
// for those, chat is counted and the stream recorded; a chat spike is logged as a moment, and once
// it has played out it is cut from the recording and queued as a live job (posted at once, 15d).
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  addLiveMoment,
  chatSpikes,
  insertJob,
  lastLiveMoment,
  listJobs,
  listSources,
  liveCutsSince,
  readSettings,
  setLiveCut,
  type YtDlpContext,
} from '@snipster/core';
import type { FocusGame, LiveNow, LiveSettings, Source } from '@snipster/shared';
import { raise, type WebDeps } from './alerts.ts';
import { refreshIdle } from './idle.ts';
import type { Reader } from './live-chat.ts';
import { cutSegments, pruneSegments, startRecorder } from './live-record.ts';
import { type LiveStream, liveStream } from './live-streams.ts';
import { dataDir } from './paths.ts';

export type LiveDeps = WebDeps & { readonly wake: () => void; readonly ytDlp: YtDlpContext };

type Watch = {
  readonly name: string;
  readonly url: string;
  readonly title: string;
  readonly sampled: boolean;
  viewers: number;
  // Moments found since the watch started.
  moments: number;
  readonly since: number;
  readonly counts: Map<number, number>;
  readonly chat: Reader & { read?: () => Promise<void> };
  recorder: Reader | null;
  // Moments logged and not cut yet: their id and wall time (epoch ms).
  pending: { readonly id: number; readonly at: number; readonly ratio: number }[];
};

const watches = new Map<string, Watch>();

const SECOND = 1000;
const HISTORY_S = 20 * 60;
// Chat needs a baseline before a spike means anything.
const WARMUP_S = 5 * 60;
const BEFORE_MS = 90 * SECOND;
const AFTER_MS = 45 * SECOND;
// Segments are flushed every 10 s, so a cut waits a little past the moment's end.
const SETTLE_MS = 20 * SECOND;
// Two spikes this close are one moment (the cut covers both).
const SAME_MOMENT_MS = BEFORE_MS;
// ponytail: YouTube's chat sample tops out near 1.8× its usual rate, so a third of the ratio's
// excess counts there (3 → 1.7). Tune if it fires on noise or never.
const SAMPLED_SCALE = 0.35;
// A recorded stream keeps its place unless another has half again its audience (a swap restarts
// the recording and loses its last minutes).
const STICKY = 1.5;

// Live but over the recording limit, shown in the Queue.
let skipped: LiveNow['skipped'] = [];

const liveDir = (sourceId: string) => join(dataDir(), 'live', sourceId);

function stopWatch(sourceId: string) {
  const watch = watches.get(sourceId);
  watch?.chat.close();
  watch?.recorder?.close();
  watches.delete(sourceId);
}

async function ensureWatch(deps: LiveDeps, source: Source, stream: LiveStream): Promise<Watch> {
  const dir = liveDir(source.id);
  await mkdir(join(dir, 'chat'), { recursive: true });
  let watch = watches.get(source.id);
  if (!watch || watch.url !== stream.url || !watch.chat.alive()) {
    stopWatch(source.id);
    const counts = new Map<number, number>();
    const chat = stream.chat(
      (atMs) => {
        const second = Math.floor(atMs / SECOND);
        counts.set(second, (counts.get(second) ?? 0) + 1);
      },
      join(dir, 'chat'),
    );
    watch = {
      name: source.name,
      url: stream.url,
      title: stream.title,
      sampled: stream.sampledChat === true,
      viewers: stream.viewers,
      moments: 0,
      since: deps.now().getTime(),
      counts,
      chat,
      recorder: null,
      pending: [],
    };
    watches.set(source.id, watch);
    raise(deps, 'live', `${source.name} is live: watching chat and recording.`);
  }
  watch.viewers = stream.viewers;
  if (!watch.recorder?.alive()) {
    watch.recorder = await startRecorder(deps.ytDlp, stream.url, dir);
  }
  return watch;
}

// New spikes in the last minutes of chat become moments (logged, then cut once they played out).
function findMoments(deps: LiveDeps, source: Source, watch: Watch, ratio: number) {
  const nowS = Math.floor(deps.now().getTime() / SECOND);
  const fromS = Math.max(Math.floor(watch.since / SECOND), nowS - HISTORY_S);
  for (const second of watch.counts.keys()) {
    if (second < fromS) {
      watch.counts.delete(second);
    }
  }
  if (nowS - Math.floor(watch.since / SECOND) < WARMUP_S) {
    return;
  }
  const rate = Array.from({ length: nowS - fromS }, (_, i) => watch.counts.get(fromS + i) ?? 0);
  const threshold = watch.sampled ? 1 + (ratio - 1) * SAMPLED_SCALE : ratio;
  for (const spike of chatSpikes({ rate }, threshold)) {
    const at = (fromS + spike.atS) * SECOND;
    const last = lastLiveMoment(deps.db, source.id);
    if (
      at < deps.now().getTime() - 3 * 60 * SECOND ||
      (last !== null && at - last < SAME_MOMENT_MS)
    ) {
      continue;
    }
    const id = addLiveMoment(deps.db, { sourceId: source.id, at, ratio: spike.ratio });
    watch.pending.push({ id, at, ratio: spike.ratio });
    watch.moments += 1;
    const time = new Date(at).toLocaleTimeString();
    raise(deps, 'live', `${source.name}: chat spiked ×${spike.ratio.toFixed(1)} at ${time}.`);
  }
}

// Windows refuses these in file names; a title can be long.
const fileTitle = (title: string) =>
  title
    .replace(/[<>:"/\\|?*]/g, '')
    .trim()
    .slice(0, 80);

const startOfDay = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

// Cuts the moments that have played out; a source with a live job still queued, or a day past its
// cap, skips them (they stay logged).
async function cutReady(deps: LiveDeps, source: Source, watch: Watch, live: LiveSettings) {
  const now = deps.now().getTime();
  const ready = watch.pending.filter((m) => now >= m.at + AFTER_MS + SETTLE_MS);
  watch.pending = watch.pending.filter((m) => !ready.includes(m));
  for (const moment of ready) {
    const queued = listJobs(deps.db).some(
      (j) => j.origin === 'live' && j.sourceId === source.id && j.status === 'pending',
    );
    // Cuts a few more than the posts, since the quality bar drops some.
    const capped = liveCutsSince(deps.db, startOfDay(deps.now())) >= live.perDay * 3;
    if (queued || capped) {
      continue;
    }
    // Named after the stream: the job reads its title from the file name (steps/metadata.ts).
    const dir = join(dataDir(), 'live', 'cuts', String(moment.at));
    await mkdir(dir, { recursive: true });
    const out = join(dir, `${fileTitle(watch.title) || source.name}.mp4`);
    const span = { fromMs: moment.at - BEFORE_MS, toMs: moment.at + AFTER_MS };
    const cutStart = await cutSegments(liveDir(source.id), span, out);
    if (cutStart === null) {
      continue;
    }
    const job = insertJob(deps.db, {
      id: crypto.randomUUID(),
      url: out,
      sourceId: source.id,
      origin: 'live',
    });
    setLiveCut(deps.db, moment.id, job.id, cutStart);
    deps.wake();
  }
}

type Found = { readonly source: Source; readonly stream: LiveStream };

async function watchStream(deps: LiveDeps, { source, stream }: Found, live: LiveSettings) {
  const watch = await ensureWatch(deps, source, stream);
  await watch.chat.read?.();
  findMoments(deps, source, watch, live.ratio);
  await cutReady(deps, source, watch, live);
  await pruneSegments(liveDir(source.id), deps.now().getTime());
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

// The sources live in the focus game now; two sources of one channel are one stream.
async function findLive(deps: LiveDeps, sources: readonly Source[], focus: FocusGame) {
  const found: Found[] = [];
  for (const source of sources) {
    try {
      const stream = await liveStream(deps, source, focus);
      if (stream && !found.some((f) => f.stream.url === stream.url)) {
        found.push({ source, stream });
      }
    } catch (error) {
      deps.ytDlp.log(`live ${source.name}: ${errorText(error)}`);
    }
  }
  return found;
}

const weight = ({ source, stream }: Found) =>
  stream.viewers * (watches.has(source.id) ? STICKY : 1);

// Recordings of streams no longer recorded are deleted (about 1 GB each).
async function dropRecordings(kept: readonly Found[]) {
  const root = join(dataDir(), 'live');
  for (const id of await readdir(root).catch(() => [])) {
    if (id !== 'cuts' && !kept.some((f) => f.source.id === id)) {
      await pruneSegments(join(root, id), Number.POSITIVE_INFINITY);
    }
  }
}

// Each minute: the biggest live focus streams (Settings › Live clips' limit) are watched and
// recorded; the rest are listed as skipped, since every recording takes about 6 Mbps.
export async function liveTick(deps: LiveDeps): Promise<void> {
  await refreshIdle();
  const { live, autonomy } = readSettings(deps.db);
  const sources = live.enabled ? listSources(deps.db).filter((s) => s.allowed && s.channelUrl) : [];
  const ranked = (await findLive(deps, sources, autonomy.focusGame)).sort(
    (a, b) => weight(b) - weight(a),
  );
  const kept = ranked.slice(0, live.record);
  skipped = ranked
    .slice(live.record)
    .map((f) => ({ name: f.source.name, viewers: f.stream.viewers }));
  for (const id of watches.keys()) {
    if (!kept.some((f) => f.source.id === id)) {
      stopWatch(id);
    }
  }
  await dropRecordings(kept);
  for (const found of kept) {
    try {
      await watchStream(deps, found, live);
    } catch (error) {
      deps.ytDlp.log(`live ${found.source.name}: ${errorText(error)}`);
    }
  }
  // An idle PC can start a queued live job now.
  deps.wake();
}

// While a focus stream is watched, only live clips run (no discovery, no found streams), unless
// Settings › Live clips lets found streams run too.
export const liveOnly = (db: LiveDeps['db']) => watches.size > 0 && !readSettings(db).live.runFound;

const PER_MIN_S = 5 * 60;

export function liveNow(nowMs: number): LiveNow {
  const nowS = Math.floor(nowMs / SECOND);
  const watching = [...watches.values()].map((w) => {
    let recent = 0;
    for (const [second, n] of w.counts) {
      recent += second >= nowS - PER_MIN_S ? n : 0;
    }
    return {
      name: w.name,
      title: w.title,
      url: w.url,
      viewers: w.viewers,
      since: new Date(w.since).toISOString(),
      perMin: Math.round(recent / (PER_MIN_S / 60)),
      recording: w.recorder?.alive() ?? false,
      warmupLeftS: Math.max(0, WARMUP_S - Math.floor((nowMs - w.since) / SECOND)),
      moments: w.moments,
    };
  });
  return { watching, skipped };
}
