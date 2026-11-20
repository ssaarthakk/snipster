// The live watcher (15c, 15d). Each minute: which allowed sources stream the focus game live now;
// the biggest of each niche, then the biggest of the rest, are watched (live-watch.ts: chat
// counted, the stream recorded, chat spikes cut and queued as live jobs). You can stop one stream,
// or pause live clips altogether.
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { listSources, readSettings } from '@snipster/core';
import type { FocusGame, LiveNow, Source } from '@snipster/shared';
import { CUTS_FOLDER, type LiveDeps, liveRoot } from './live-cut.ts';
import { errorText } from './live-record.ts';
import { liveStream } from './live-streams.ts';
import { drainWatch, type Found, stopWatch, WARMUP_S, watches, watchStream } from './live-watch.ts';

const SECOND = 1000;
// A recorded stream keeps its place unless another has half again its audience (a swap restarts
// the recording and loses its last minutes).
const STICKY = 1.5;
// A watched stream stays watched through this many failed "is it live" checks in a row (minutes).
const MAX_MISSES = 5;

// Live but over the recording limit, shown in the Queue.
let skipped: LiveNow['skipped'] = [];
// Streams you stopped (Queue › Live now), by source id, until you record them again or they end.
// ponytail: in memory, so a daemon restart records them again; save it if that surprises.
type Stopped = { readonly name: string; readonly viewers: number; readonly url: string };
const stopped = new Map<string, Stopped>();
// A channel can be two sources: a stop holds for the stream, whichever source finds it.
const isStopped = ({ source, stream }: Found) =>
  stopped.has(source.id) || [...stopped.values()].some((s) => s.url === stream.url);

// Each source's stream as last seen live, and its failed checks in a row since.
const lastSeen = new Map<string, Found>();
const misses = new Map<string, number>();

// The sources live in the focus game now (two sources of one channel are one stream), and the ones
// whose check failed: those may still be live. A failed check (the network dropping for a minute)
// is not the stream ending, so a watched stream stays watched as it was last seen for a few
// minutes: ending its watch gives up its recording.
async function findLive(deps: LiveDeps, sources: readonly Source[], focus: FocusGame) {
  const found: Found[] = [];
  const unknown = new Set<string>();
  const add = (one: Found | null | undefined) => {
    if (one && !found.some((f) => f.stream.url === one.stream.url)) {
      found.push(one);
    }
  };
  for (const source of sources) {
    try {
      const stream = await liveStream(deps, source, focus);
      misses.delete(source.id);
      lastSeen.delete(source.id);
      if (stream) {
        lastSeen.set(source.id, { source, stream });
        add({ source, stream });
      }
    } catch (error) {
      const missed = (misses.get(source.id) ?? 0) + 1;
      misses.set(source.id, missed);
      unknown.add(source.id);
      add(watches.has(source.id) && missed <= MAX_MISSES ? lastSeen.get(source.id) : null);
      deps.ytDlp.log(`live ${source.name}: ${errorText(error)}`);
    }
  }
  return { found, unknown };
}

const weight = ({ source, stream }: Found) =>
  stream.viewers * (watches.has(source.id) ? STICKY : 1);

// Each niche's biggest stream first, so every channel gets live clips (one streamer, one vtuber);
// slots left over go to the biggest of the rest. `ranked` is biggest first.
export function pickRecorded(ranked: readonly Found[], limit: number): Found[] {
  const firsts = ranked.filter(
    (f, i) => ranked.findIndex((g) => g.source.niche === f.source.niche) === i,
  );
  return [...firsts, ...ranked.filter((f) => !firsts.includes(f))].slice(0, limit);
}

// The folders of streams no longer watched are deleted (about 1 GB of segments each, and the chat
// file). A recorder that has just stopped may still hold its last file: the next minute deletes it.
async function dropRecordings(deps: LiveDeps, watched: ReadonlySet<string>) {
  for (const id of await readdir(liveRoot()).catch(() => [])) {
    if (id === CUTS_FOLDER || watched.has(id)) {
      continue;
    }
    try {
      await rm(join(liveRoot(), id), { recursive: true, force: true });
    } catch (error) {
      deps.ytDlp.log(`live: the recording of ${id} is not deleted yet: ${errorText(error)}`);
    }
  }
}

// A stop lasts as long as the stream: its next one is recorded again.
function forgetEnded(found: readonly Found[], unknown: ReadonlySet<string>) {
  for (const id of [...stopped.keys()]) {
    if (!unknown.has(id) && !found.some((f) => f.source.id === id)) {
      stopped.delete(id);
    }
  }
}

// The watches of streams that ended or lost their slot stop recording. The ones with moments still
// waiting stay (their ids are returned) until those are cut from what was recorded.
async function drainOthers(deps: LiveDeps, kept: readonly Found[]): Promise<string[]> {
  const draining: string[] = [];
  for (const id of [...watches.keys()].filter((id) => !kept.some((f) => f.source.id === id))) {
    try {
      if (!(await drainWatch(deps, id))) {
        draining.push(id);
      }
    } catch (error) {
      draining.push(id);
      deps.ytDlp.log(`live: ${id}: ${errorText(error)}`);
    }
  }
  return draining;
}

// Each minute: each niche's biggest live focus stream, then the biggest of the rest, are watched
// and recorded up to Settings › Live clips' limit; the rest are listed as skipped, since every
// recording takes about 6 Mbps.
export async function liveTick(deps: LiveDeps): Promise<void> {
  const { live, autonomy } = readSettings(deps.db);
  const sources = live.enabled ? listSources(deps.db).filter((s) => s.allowed && s.channelUrl) : [];
  const { found, unknown } = await findLive(deps, sources, autonomy.focusGame);
  // Paused: nothing was looked for, so no stream is known to have ended.
  if (live.enabled) {
    forgetEnded(found, unknown);
  }
  const ranked = found.filter((f) => !isStopped(f)).sort((a, b) => weight(b) - weight(a));
  const kept = pickRecorded(ranked, live.record);
  skipped = ranked
    .filter((f) => !kept.includes(f))
    .map((f) => ({ name: f.source.name, viewers: f.stream.viewers }));
  const draining = await drainOthers(deps, kept);
  await dropRecordings(deps, new Set([...kept.map((f) => f.source.id), ...draining]));
  for (const stream of kept) {
    // Stopped or paused while this minute's checks ran: watching it now would start it again.
    if (isStopped(stream) || !readSettings(deps.db).live.enabled) {
      continue;
    }
    try {
      await watchStream(deps, stream, live);
    } catch (error) {
      deps.ytDlp.log(`live ${stream.source.name}: ${errorText(error)}`);
    }
  }
}

// Settings › Live clips turned off, or the Queue's "Pause live clips": every recording and chat
// reader stops now, not at the next minute (which then deletes the recordings).
export function stopLive(): void {
  for (const id of [...watches.keys()]) {
    stopWatch(id, 'live clips were paused');
  }
  skipped = [];
}

// The Queue's Stop on one stream: false when it is not being watched.
export function stopStream(sourceId: string): boolean {
  const watch = watches.get(sourceId);
  if (!watch) {
    return false;
  }
  stopped.set(sourceId, { name: watch.name, viewers: watch.viewers, url: watch.url });
  stopWatch(sourceId, 'you stopped this stream');
  return true;
}

// The Queue's Record on a stopped stream: the next minute watches it again.
export function recordStream(sourceId: string): void {
  stopped.delete(sourceId);
}

// While a focus stream is watched, only live clips run (no discovery, no found streams), unless
// Settings › Live clips lets found streams run too.
export const liveOnly = (db: LiveDeps['db']) => watches.size > 0 && !readSettings(db).live.runFound;

const PER_MIN_S = 5 * 60;

export function liveNow(nowMs: number): LiveNow {
  const nowS = Math.floor(nowMs / SECOND);
  // A watch that only cuts what its ended stream left is not live now.
  const watching = [...watches]
    .filter(([, w]) => !w.ended)
    .map(([id, w]) => {
      let recent = 0;
      for (const [second, n] of w.counts) {
        recent += second >= nowS - PER_MIN_S ? n : 0;
      }
      return {
        id,
        name: w.name,
        title: w.title,
        url: w.url,
        viewers: w.viewers,
        since: new Date(w.since).toISOString(),
        perMin: Math.round(recent / (PER_MIN_S / 60)),
        recording: w.recorder?.alive() ?? false,
        warmupLeftS: Math.max(0, WARMUP_S - Math.floor((nowMs - w.since) / SECOND)),
        moments: w.moments,
        cuts: w.cuts,
        waiting: w.pending.length,
      };
    });
  const stoppedNow = [...stopped].map(([id, s]) => ({ id, name: s.name, viewers: s.viewers }));
  return { watching, skipped, stopped: stoppedNow };
}
