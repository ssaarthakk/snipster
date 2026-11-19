// One live stream's watch (15c, 15d): its chat counted per second, its rolling recording kept
// healthy, chat spikes logged as moments, and the moments cut (live-cut.ts).
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { addLiveMoment, chatSpikes, lastLiveMoment } from '@snipster/core';
import type { LiveSettings, Source } from '@snipster/shared';
import { raise } from './alerts.ts';
import type { Reader } from './live-chat.ts';
import { BEFORE_MS, type CutWatch, cutReady, type LiveDeps, liveDir } from './live-cut.ts';
import { errorText, pruneSegments, recorderFault, startRecorder } from './live-record.ts';
import type { LiveStream } from './live-streams.ts';

export type Found = { readonly source: Source; readonly stream: LiveStream };

type Watch = CutWatch & {
  readonly source: Source;
  readonly name: string;
  readonly url: string;
  readonly sampled: boolean;
  viewers: number;
  // Moments found since the watch started.
  moments: number;
  readonly since: number;
  readonly counts: Map<number, number>;
  chat: ReturnType<LiveStream['chat']>;
  recorder: Reader | null;
  // When the recorder was started (epoch ms): it is judged by what it wrote since.
  recorderSince: number;
  // Its stream ended or lost its recording slot: nothing more is recorded, and the watch stays
  // only until the moments still waiting are cut (drainWatch).
  ended: boolean;
  readonly log: (text: string) => void;
};

// The streams watched now, by source id.
export const watches = new Map<string, Watch>();

const SECOND = 1000;
const HISTORY_S = 20 * 60;
// Chat needs a baseline before a spike means anything.
export const WARMUP_S = 5 * 60;
// Two spikes this close are one moment (the cut covers both).
const SAME_MOMENT_MS = BEFORE_MS;
// ponytail: YouTube's chat sample tops out near 1.8× its usual rate, so a third of the ratio's
// excess counts there (3 → 1.7). Tune if it fires on noise or never.
const SAMPLED_SCALE = 0.35;

// Ends a watch now. The moments it still had waiting are given up, and the log says so.
export function stopWatch(sourceId: string, why: string) {
  const watch = watches.get(sourceId);
  if (!watch) {
    return;
  }
  watch.chat.close();
  watch.recorder?.close();
  if (watch.pending.length) {
    watch.log(`${watch.pending.length} moments waiting were not cut: ${why}`);
  }
  watches.delete(sourceId);
}

// A watch whose stream ended or lost its recording slot: its readers stop, and each minute the
// strongest moment still waiting is cut from what was recorded. True once nothing waits and the
// watch is gone (its recording can be deleted then).
export async function drainWatch(deps: LiveDeps, sourceId: string): Promise<boolean> {
  const watch = watches.get(sourceId);
  if (!watch) {
    return true;
  }
  if (!watch.ended) {
    watch.ended = true;
    watch.chat.close();
    watch.recorder?.close();
    watch.recorder = null;
  }
  await cutReady(deps, watch.source, watch);
  if (watch.pending.length) {
    return false;
  }
  watches.delete(sourceId);
  return true;
}

const openChat = (stream: LiveStream, counts: Map<number, number>, dir: string) =>
  stream.chat(
    (atMs) => {
      const second = Math.floor(atMs / SECOND);
      counts.set(second, (counts.get(second) ?? 0) + 1);
    },
    join(dir, 'chat'),
  );

function newWatch(deps: LiveDeps, source: Source, stream: LiveStream): Watch {
  const counts = new Map<number, number>();
  raise(deps, 'live', `${source.name} is live: watching chat and recording.`);
  return {
    source,
    name: source.name,
    url: stream.url,
    title: stream.title,
    sampled: stream.sampledChat === true,
    viewers: stream.viewers,
    moments: 0,
    cuts: 0,
    since: deps.now().getTime(),
    counts,
    chat: openChat(stream, counts, liveDir(source.id)),
    recorder: null,
    recorderSince: 0,
    ended: false,
    pending: [],
    blocked: null,
    log: (text) => deps.ytDlp.log(`live ${source.name}: ${text}`),
  };
}

// A recorder that has stopped, or that runs without writing a usable recording, is replaced.
async function keepRecording(deps: LiveDeps, source: Source, watch: Watch) {
  const dir = liveDir(source.id);
  const clock = { startedMs: watch.recorderSince, nowMs: deps.now().getTime() };
  const fault = watch.recorder?.alive() ? await recorderFault(deps.ytDlp, dir, clock) : null;
  if (fault) {
    watch.log(`recording restarted: ${fault}`);
    watch.recorder?.close();
    // `alive` only turns false once ffmpeg is gone; the new recorder starts now.
    watch.recorder = null;
  }
  if (watch.recorder?.alive()) {
    return;
  }
  const recorder = await startRecorder(deps.ytDlp, { url: watch.url, name: source.name, dir });
  // Stopped (the Queue's Stop or Pause) while yt-dlp looked up the stream's link: nobody would
  // ever close this recorder.
  if (watches.get(source.id) !== watch) {
    recorder.close();
    return;
  }
  watch.recorder = recorder;
  watch.recorderSince = deps.now().getTime();
}

async function ensureWatch(deps: LiveDeps, source: Source, stream: LiveStream): Promise<Watch> {
  const dir = liveDir(source.id);
  await mkdir(join(dir, 'chat'), { recursive: true });
  let watch = watches.get(source.id);
  if (!watch || watch.url !== stream.url) {
    stopWatch(source.id, 'a new stream started');
    watch = newWatch(deps, source, stream);
    watches.set(source.id, watch);
  } else if (watch.ended || !watch.chat.alive()) {
    // Only the reader restarts: the recording, the counts so far and the moments waiting stay.
    watch.log('chat reader restarted');
    watch.chat.close();
    watch.chat = openChat(stream, watch.counts, dir);
    watch.ended = false;
  }
  watch.viewers = stream.viewers;
  try {
    await keepRecording(deps, source, watch);
  } catch (error) {
    // No link this minute (the stream is ending, or the network): what is recorded can still be cut.
    watch.log(`recording not started: ${errorText(error)}`);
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

// One minute of one stream: chat read, spikes logged, the strongest ready moment cut, old segments
// deleted.
export async function watchStream(deps: LiveDeps, { source, stream }: Found, live: LiveSettings) {
  const watch = await ensureWatch(deps, source, stream);
  await watch.chat.read?.();
  findMoments(deps, source, watch, live.ratio);
  await cutReady(deps, source, watch);
  await pruneSegments(liveDir(source.id), deps.now().getTime());
}
