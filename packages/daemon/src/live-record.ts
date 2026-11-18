// A rolling recording of a live stream (15d): ffmpeg copies the stream's HLS into 10 s segments
// named by their local start time; older ones are deleted. A moment is cut from the segments, so
// one path works for Twitch, Kick and YouTube, with no wait for a VOD.
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runChecked, runProcess, runYtDlp, type YtDlpContext } from '@snipster/core';
import type { Reader } from './live-chat.ts';

const SEGMENT_S = 10;
// Kept a while past the longest cut (90 s before a moment, 45 s after) for a late tick.
const KEEP_MS = 20 * 60_000;
// Up to 1080p (Shorts are 1080 wide; 60 fps is kept). YouTube live has separate video and audio
// streams (two links); Twitch and Kick one muxed stream.
const FORMAT = 'bv*[height<=1080]+ba/b[height<=1080]/b';
const NAME = /^seg-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.ts$/;

function recordArgs(links: readonly string[], dir: string): string[] {
  const audio = links.length > 1 ? '1:a:0' : '0:a:0?';
  return [
    ...['-hide_banner', '-loglevel', 'error', '-nostats'],
    ...links.flatMap((link) => ['-i', link]),
    ...['-map', '0:v:0', '-map', audio, '-c', 'copy'],
    ...['-f', 'segment', '-segment_time', String(SEGMENT_S), '-reset_timestamps', '1'],
    ...['-strftime', '1', join(dir, 'seg-%Y%m%d-%H%M%S.ts')],
  ];
}

// Records until closed or the stream's link stops (it expires after hours); the live loop starts
// a new one then.
export async function startRecorder(ctx: YtDlpContext, url: string, dir: string): Promise<Reader> {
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
      ctx.log(`live recording of ${url} ended (exit ${code}): ${stderr.trim().slice(-300)}`);
    })
    .catch((error: unknown) => ctx.log(`live recording of ${url} failed: ${String(error)}`))
    .finally(() => {
      alive = false;
    });
  return { alive: () => alive, close: () => controller.abort() };
}

type Segment = { readonly file: string; readonly startMs: number };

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

// Joins the segments covering [fromMs, toMs] into `out`; returns the cut's real start (epoch ms),
// or null when the recording doesn't cover most of it (it started late or broke off).
export async function cutSegments(
  dir: string,
  span: { fromMs: number; toMs: number },
  out: string,
) {
  const all = await segments(dir);
  // The newest segment is still being written.
  const done = all.slice(0, -1);
  const picked = done.filter(
    (s) => s.startMs + SEGMENT_S * 1000 > span.fromMs && s.startMs < span.toMs,
  );
  const first = picked[0];
  if (!first || picked.length * SEGMENT_S * 1000 < (span.toMs - span.fromMs) * 0.6) {
    return null;
  }
  const list = `${out}.txt`;
  await writeFile(list, picked.map((s) => `file '${s.file.replaceAll('\\', '/')}'`).join('\n'));
  await runChecked(
    runProcess,
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      list,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      out,
    ],
    { timeoutMs: 5 * 60_000 },
  );
  await rm(list, { force: true });
  return first.startMs;
}
