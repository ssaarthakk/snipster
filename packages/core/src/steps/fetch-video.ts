// S1 part two for a link (Phase 9): once the Shorts are designed, only the stretches of video they
// can use are downloaded (each Short's design window plus a margin), at the same 1080p as before.
// A section is cut at the nearest keyframe, so where it really starts is found from its sound.
// The video page is read once and every section downloads from that read (--load-info-json): each
// read counts toward YouTube's 429 rate limit, and a page read per section hit it (2026-10-20).
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { MediaSchema, type SourceInfo, type VideoSection } from '@snipster/shared';
import { MediaError } from '../errors.ts';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { ALIGN_RATE, crossCorrelate } from '../media/align.ts';
import { MARGIN_S, ms, type Range, sectionRanges } from '../media/sections.ts';
import { VIDEO_INDEX } from '../media/video-index.ts';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';
import { lastLine, runYtDlp } from '../ytdlp.ts';
import { designWindows } from './design.ts';
import { encodeArgs, FILE_RETRIES, probe } from './fetch.ts';

// HLS only: ffmpeg jumps straight to a section in a segmented stream. Twitch has one stream with
// sound; YouTube has HLS H.264 video and HLS audio. YouTube's single-file formats (AV1/VP9 + Opus)
// seek over a throttled multi-GB download and never finished in a test (2026-10-04).
const hlsUpTo = (height: number) => [
  `b[protocol^=m3u8][height<=${height}]`,
  `bv*[protocol^=m3u8][height<=${height}][vcodec^=avc1]+ba[protocol^=m3u8]`,
  `bv*[protocol^=m3u8][height<=${height}]+ba[protocol^=m3u8]`,
];
export const SECTION_FORMAT = hlsUpTo(1440).join('/');
// The look's frames are 512 px tiles. A stream without a 480p variant (a Twitch non-partner's
// source-only VOD) falls back to the Shorts' format.
export const LOOK_FORMAT = [...hlsUpTo(480), SECTION_FORMAT].join('/');
// A section downloads at a few MB/s on its own; a few at once use the connection better.
const PARALLEL = 3;
// 20 s of a section's sound are matched within this much either side of where they should be:
// Twitch cuts at its segments, up to 10 s apart.
const MATCH_S = 20;
const SEARCH_S = 15;
// Below this the sound doesn't match: the video would be out of sync, so the step fails instead.
const MIN_SCORE = 0.5;
const MINUTE = 60_000;
// The page read: its stream URLs last hours (YouTube's expire after about 6), longer than a step.
const infoPath = (dir: string) => `${dir}/info.json`;

// `skipUnusable`: a section that downloaded but can't be used (cut short, out of sync) is left out.
export type SectionFetch = {
  readonly url: string;
  readonly ranges: readonly Range[];
  readonly dir: string;
  readonly format: string;
  readonly skipUnusable?: boolean;
};

type Placed = { readonly range: Range; readonly index: number };
const sectionName = (job: SectionFetch, { index }: Placed) =>
  `${job.dir}/${String(index).padStart(2, '0')}`;

const sectionArgs = (job: SectionFetch, range: Range, output: string) => [
  ...['--download-sections', `*${ms(range.start)}-${ms(range.end)}`, '-f', job.format],
  ...['--merge-output-format', 'mp4', '--no-playlist', '--no-progress', ...FILE_RETRIES],
  ...['-o', output],
  ...['--print', 'after_move:filepath', '--load-info-json', infoPath(job.dir)],
];

type Raw = { readonly input: string; readonly fromS?: number; readonly seconds: number };

// Mono 8 kHz samples, timed from the file's own zero (padded if its sound starts late).
export const rawAudioArgs = ({ input, fromS, seconds }: Raw, output: string) => [
  ...['-v', 'error', '-y', ...(fromS === undefined ? [] : ['-ss', fromS.toFixed(3)])],
  ...['-t', seconds.toFixed(3), '-i', input, '-vn', '-ac', '1', '-ar', String(ALIGN_RATE)],
  ...['-af', 'aresample=async=1:first_pts=0', '-f', 's16le', output],
];

// Runs one raw extraction and reads its samples.
async function samples(ctx: WorkerContext, jobDir: string, raw: Raw, out: string) {
  await runChecked(ctx.run, 'ffmpeg', rawAudioArgs(raw, out), {
    cwd: jobDir,
    timeoutMs: 5 * MINUTE,
  });
  const bytes = await readFile(out);
  await rm(out);
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + (bytes.length & ~1));
  return Float32Array.from(new Int16Array(copy), (v) => v / 32_768);
}

type Section = { readonly file: string; readonly askedS: number; readonly durationS: number };

// Where the section's video starts in the stream, from `intoS` seconds of its sound; null when
// that stretch doesn't match (silence, a muted part).
async function matchAt(ctx: WorkerContext, jobDir: string, section: Section, intoS: number) {
  const base = join(jobDir, section.file.replace(/\.mp4$/, ''));
  const fromS = Math.max(0, section.askedS + intoS - SEARCH_S);
  const reference = { input: 'audio.wav', fromS, seconds: MATCH_S + 2 * SEARCH_S };
  const piece = { input: section.file, fromS: intoS, seconds: MATCH_S };
  const [stream, own] = [
    await samples(ctx, jobDir, reference, `${base}.ref.raw`),
    await samples(ctx, jobDir, piece, `${base}.raw`),
  ];
  const { lag, score } = crossCorrelate(own, stream);
  return { start: ms(fromS + lag / ALIGN_RATE - intoS), score };
}

// The section's start in source time, from its opening sound, or from its middle when the opening
// is silent.
async function placeSection(ctx: WorkerContext, jobDir: string, section: Section) {
  const middle = Math.max(0, (section.durationS - MATCH_S) / 2);
  let best = { start: 0, score: -1 };
  for (const intoS of [...new Set([0, middle])]) {
    best = await matchAt(ctx, jobDir, section, intoS);
    if (best.score >= MIN_SCORE) {
      return best.start;
    }
  }
  throw new MediaError(
    `Couldn't line up ${section.file} with the stream's audio (match ${best.score.toFixed(2)}); its video would be out of sync`,
  );
}

async function downloadSection(
  ctx: WorkerContext,
  jobDir: string,
  job: SectionFetch,
  place: Placed,
) {
  const { range } = place;
  const options = { cwd: jobDir, timeoutMs: 60 * MINUTE };
  const output = `${sectionName(job, place)}.%(ext)s`;
  const result = await runYtDlp(ctx, sectionArgs(job, range, output), options);
  const path = lastLine(result.stdout);
  if (!path) {
    throw new MediaError(`yt-dlp saved nothing for ${ms(range.start)}–${ms(range.end)} s`);
  }
  return resolve(jobDir, path);
}

// Variable frame rate drifts A/V after cuts: such a section is re-encoded to a constant one.
async function constantRate(ctx: WorkerContext, jobDir: string, file: string, fps: number) {
  const cfr = file.replace(/\.mp4$/, '.cfr.mp4');
  const options = { cwd: jobDir, timeoutMs: 30 * MINUTE };
  try {
    await runChecked(ctx.run, 'ffmpeg', encodeArgs(file, 'h264_nvenc', fps, cfr), options);
  } catch (error) {
    ctx.log(`NVENC encode failed, using libx264: ${String(error)}`);
    await runChecked(ctx.run, 'ffmpeg', encodeArgs(file, 'libx264', fps, cfr), options);
  }
  await rename(join(jobDir, cfr), join(jobDir, file));
}

type Fetched = VideoSection & { readonly reencoded: boolean };

async function fetchSection(ctx: WorkerContext, jobDir: string, job: SectionFetch, place: Placed) {
  const file = `${sectionName(job, place)}.mp4`;
  const saved = await downloadSection(ctx, jobDir, job, place);
  if (saved !== resolve(jobDir, file)) {
    await rename(saved, join(jobDir, file));
  }
  const { reencodeReason, durationS, fps } = await probe(ctx, join(jobDir, file));
  // yt-dlp can end an HLS section early and still succeed (a 51 min section saved 30 min,
  // 2026-10-05). Keyframe cuts trim at most a margin at each end; more means a Short is missing.
  const lengthS = place.range.end - place.range.start;
  if (durationS < lengthS - 2 * MARGIN_S) {
    throw new MediaError(
      `The download of ${file} stopped early (${Math.round(durationS)} of ${Math.round(lengthS)} s); retry the job`,
    );
  }
  if (reencodeReason) {
    ctx.log(`${file}: ${reencodeReason}, re-encoding to a constant frame rate`);
    await constantRate(ctx, jobDir, file, fps);
  }
  const start = await placeSection(ctx, jobDir, { file, askedS: place.range.start, durationS });
  return { file, start, end: ms(start + durationS), reencoded: reencodeReason !== null };
}

// A section that can't be used, when the job can do without it: logged and left out.
async function fetchOrSkip(
  ctx: WorkerContext,
  jobDir: string,
  job: SectionFetch,
  place: Placed,
): Promise<Fetched | null> {
  try {
    return await fetchSection(ctx, jobDir, job, place);
  } catch (error) {
    if (!job.skipUnusable || !(error instanceof MediaError)) {
      throw error;
    }
    ctx.log(`Skipped the video at ${place.range.start} s: ${error.message}`);
    return null;
  }
}

// Downloads and places each range into job.dir, a few at a time, in range order. After a failure no
// new section starts, and the running ones finish first, so none still holds a file when the step
// is retried.
export async function fetchSections(
  ctx: WorkerContext,
  jobDir: string,
  job: SectionFetch,
): Promise<Fetched[]> {
  const { ranges } = job;
  if (ranges.length === 0) {
    return [];
  }
  const args = ['--dump-single-json', '--no-playlist', job.url];
  const info = await runYtDlp(ctx, args, { cwd: jobDir, timeoutMs: 5 * MINUTE });
  await writeFile(join(jobDir, infoPath(job.dir)), info.stdout);
  const results: (Fetched | null)[] = [];
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (next < ranges.length && !failed) {
      const index = next++;
      const range = ranges[index];
      if (range) {
        results[index] = await fetchOrSkip(ctx, jobDir, job, { range, index }).catch((error) => {
          failed = true;
          throw error;
        });
        const done = results.filter((r) => r !== undefined).length;
        ctx.progress?.(done / ranges.length, `${done} of ${ranges.length} video sections`);
      }
    }
  };
  const workers = Array.from({ length: Math.min(PARALLEL, ranges.length) }, worker);
  const outcomes = await Promise.allSettled(workers);
  const failure = outcomes.find((o) => o.status === 'rejected');
  if (failure) {
    throw failure.reason;
  }
  return results.filter((r) => r !== null);
}

// No designed Short (every moment was declined): no video is needed. Render has nothing to do,
// but reads the frame size, so a standard one stands in.
const NO_VIDEO = { width: 1920, height: 1080, fps: 30 };

export function fetchVideoStep(url: string, ctx: WorkerContext): Step {
  return {
    name: 'fetch-video',
    version: 1,
    params: { url, format: SECTION_FORMAT },
    inputs: ['shorts/index.json', 'media.json', 'audio.wav'],
    outputs: [VIDEO_INDEX, 'probe.json'],
    run: async (jobDir) => {
      const { durationS } = await readJson(join(jobDir, 'media.json'), MediaSchema);
      const ranges = sectionRanges(await designWindows(jobDir), durationS);
      await rm(join(jobDir, 'video'), { recursive: true, force: true });
      await mkdir(join(jobDir, 'video'));
      const job = { url, ranges, dir: 'video', format: SECTION_FORMAT };
      const fetched = await fetchSections(ctx, jobDir, job);
      const first = fetched[0];
      const frame = first ? await probe(ctx, join(jobDir, first.file)) : NO_VIDEO;
      const info: SourceInfo = {
        durationS,
        width: frame.width,
        height: frame.height,
        fps: frame.fps,
        reencoded: fetched.some((f) => f.reencoded),
      };
      await writeJson(join(jobDir, 'probe.json'), info);
      const sections = fetched.map(({ file, start, end }) => ({ file, start, end }));
      await writeJson(join(jobDir, VIDEO_INDEX), { sections });
    },
  };
}
