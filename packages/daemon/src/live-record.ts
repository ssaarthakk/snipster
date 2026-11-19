// A rolling recording of a live stream (15d): ffmpeg copies the stream's HLS into 10 s segments
// named by their local start time; older ones are deleted. A moment is cut from the segments, so
// one path works for Twitch, Kick and YouTube, with no wait for a VOD.
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { probe, runChecked, runProcess, runYtDlp, type YtDlpContext } from '@snipster/core';
import type { Reader } from './live-chat.ts';

const SEGMENT_S = 10;
// Kept a while past the longest cut (90 s before a moment, 45 s after), so a moment can wait for
// its channel's turn in the queue and still be cut.
export const KEEP_MS = 20 * 60_000;
// A segment closes every 10 s: this long with none means the recorder hangs on a dead link.
const STALL_MS = 45_000;
// A cut needs most of its span: less means the recording started late or broke off.
const MIN_COVER = 0.6;
// Up to 1080p (Shorts are 1080 wide; 60 fps is kept). YouTube live has separate video and audio
// streams (two links); Twitch and Kick one muxed stream.
const FORMAT = 'bv*[height<=1080]+ba/b[height<=1080]/b';
const NAME = /^seg-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.ts$/;

export function recordArgs(links: readonly string[], dir: string): string[] {
  const audio = links.length > 1 ? '1:a:0' : '0:a:0?';
  return [
    ...['-hide_banner', '-loglevel', 'error', '-nostats'],
    ...links.flatMap((link) => ['-i', link]),
    ...['-map', '0:v:0', '-map', audio, '-c', 'copy'],
    ...['-f', 'segment', '-segment_time', String(SEGMENT_S), '-reset_timestamps', '1'],
    ...['-strftime', '1', join(dir, 'seg-%Y%m%d-%H%M%S.ts')],
  ];
}

type Recording = { readonly url: string; readonly name: string; readonly dir: string };

// Records until closed or the stream's link stops (it expires after hours); the live loop starts
// a new one then. ffmpeg can stay up while writing nothing usable (a dead link, or YouTube's audio
// input gone), so the loop also asks recorderFault each minute.
export async function startRecorder(
  ctx: YtDlpContext,
  { url, name, dir }: Recording,
): Promise<Reader> {
  await mkdir(dir, { recursive: true });
  const { stdout } = await runYtDlp(ctx, ['-g', '-f', FORMAT, '--no-playlist', url], {
    timeoutMs: 2 * 60_000,
  });
  const links = stdout.trim().split('\n').filter(Boolean);
  if (!links.length) {
    throw new Error(`yt-dlp gave no stream link for ${url}`);
  }
  const controller = new AbortController();
  let alive = true;
  void runProcess('ffmpeg', recordArgs(links, dir), { signal: controller.signal })
    .then(({ code, stderr }) => {
      ctx.log(`live ${name}: recording ended (exit ${code}): ${stderr.trim().slice(-300)}`);
    })
    .catch((error: unknown) => ctx.log(`live ${name}: recording failed: ${String(error)}`))
    .finally(() => {
      alive = false;
    });
  return { alive: () => alive, close: () => controller.abort() };
}

export type Segment = { readonly file: string; readonly startMs: number };

// "seg-20261119-213005.ts" → that local time (epoch ms), or null for any other file.
function segmentStart(name: string): number | null {
  const parts = NAME.exec(name)?.slice(1).map(Number);
  if (parts?.length !== 6) {
    return null;
  }
  const [y = 0, mo = 1, d = 1, h = 0, mi = 0, sec = 0] = parts;
  return new Date(y, mo - 1, d, h, mi, sec).getTime();
}

async function segments(dir: string): Promise<Segment[]> {
  const names = await readdir(dir).catch(() => []);
  return names
    .flatMap((name) => {
      const startMs = segmentStart(name);
      return startMs === null ? [] : [{ file: join(dir, name), startMs }];
    })
    .sort((a, b) => a.startMs - b.startMs);
}

export async function pruneSegments(dir: string, nowMs: number): Promise<void> {
  for (const s of (await segments(dir)).filter((s) => s.startMs < nowMs - KEEP_MS)) {
    await rm(s.file, { force: true });
  }
}

// When the recorder started and what time it is (epoch ms).
type Clock = { readonly startedMs: number; readonly nowMs: number };

// Nothing written lately, counting from the recorder's start while it has no segment yet.
export const stalled = (all: readonly Segment[], { startedMs, nowMs }: Clock) =>
  nowMs - Math.max(startedMs, all.at(-1)?.startMs ?? 0) > STALL_MS;

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

// ffprobe and ffmpeg, through the injected runner.
type Tools = Pick<YtDlpContext, 'run'>;

// Why a running recorder must be restarted, or null: it writes nothing, or the newest segment it
// finished lacks sound or video (YouTube's audio is a second input; when that one dies ffmpeg goes
// on writing video alone and never exits).
export async function recorderFault(ctx: Tools, dir: string, clock: Clock): Promise<string | null> {
  const all = await segments(dir);
  if (stalled(all, clock)) {
    return `no new segment for ${STALL_MS / 1000} s`;
  }
  // The newest is still being written; an older one may be the last recorder's.
  const finished = all.at(-2);
  if (!finished || finished.startMs < clock.startedMs) {
    return null;
  }
  try {
    await probe(ctx, finished.file);
    return null;
  } catch (error) {
    return errorText(error);
  }
}

type Span = { readonly fromMs: number; readonly toMs: number };

// The finished segments covering the span, or null when they cover too little of it.
export function pickSegments(all: readonly Segment[], span: Span): Segment[] | null {
  // The newest segment is still being written.
  const picked = all
    .slice(0, -1)
    .filter((s) => s.startMs + SEGMENT_S * 1000 > span.fromMs && s.startMs < span.toMs);
  const covered = picked.length * SEGMENT_S * 1000;
  return covered < (span.toMs - span.fromMs) * MIN_COVER ? null : picked;
}

const concatArgs = (list: string, out: string) => [
  ...['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list],
  ...['-c', 'copy', '-movflags', '+faststart', out],
];

// The cut's real start (epoch ms), or why there is no usable cut.
type Cut = { readonly cutStart: number } | { readonly fault: string };

// Joins the segments covering the span into `out` and checks the result: a cut without sound, without
// video or far shorter than asked would only fail its job later.
// ponytail: sound that dies partway through a cut still passes (the stream is there, only shorter);
// compare the audio and video stream lengths if such cuts show up.
export async function cutSegments(ctx: Tools, dir: string, span: Span, out: string): Promise<Cut> {
  const picked = pickSegments(await segments(dir), span);
  const first = picked?.[0];
  if (!picked || !first) {
    return { fault: 'the recording does not cover it (it started late or broke off)' };
  }
  const list = `${out}.txt`;
  await writeFile(list, picked.map((s) => `file '${s.file.replaceAll('\\', '/')}'`).join('\n'));
  await runChecked(ctx.run, 'ffmpeg', concatArgs(list, out), { timeoutMs: 5 * 60_000 });
  await rm(list, { force: true });
  try {
    const { durationS } = await probe(ctx, out);
    const askedS = (span.toMs - span.fromMs) / 1000;
    return durationS < askedS * MIN_COVER
      ? { fault: `the cut is ${Math.round(durationS)} s long, of ${askedS} s asked` }
      : { cutStart: first.startMs };
  } catch (error) {
    return { fault: errorText(error) };
  }
}
