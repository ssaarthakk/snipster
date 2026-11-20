// S1 fetch: URL (yt-dlp) or local file → job/source.mp4 + probe.json (product-plan §6 S1).
import { readdir, rename, rm, stat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { formatDuration, outputFps, type SourceInfo } from '@snipster/shared';
import { z } from 'zod';
import { ProcessError } from '../errors.ts';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';
import { lastLine, runYtDlp } from '../ytdlp.ts';

const MINUTE = 60_000;

export const isUrl = (source: string) => /^https?:\/\//i.test(source);

// One machine-readable line per progress update: bytes done, total (NA for HLS), yt-dlp's estimate
// of the total, seconds left.
const PROGRESS = 'snipster-progress';
const PROGRESS_TEMPLATE = `download:${PROGRESS} %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(progress.eta)s`;

// Antivirus can hold a just-written download piece for a moment, and yt-dlp's default 3 retries
// failed a night's job on it (2026-10-04).
export const FILE_RETRIES = ['--file-access-retries', '20'];

// What to download and where: the whole video (full mode), or only the audio (fetch-audio).
type DownloadRequest = { readonly format: string; readonly output: string };
const WHOLE_VIDEO: DownloadRequest = {
  format: 'bv*[height<=1440]+ba/b',
  output: 'download.%(ext)s',
};

// Twitch VODs arrive as thousands of HLS segments; one at a time is ~3 MB/s (80+ min for a 4 h
// stream), so 8 are fetched in parallel. A stopped download resumes from its .part file.
const ytDlpArgs = (url: string, { format, output }: DownloadRequest) => [
  ...['-f', format, '--merge-output-format', 'mp4', '-N', '8', ...FILE_RETRIES],
  ...['--no-playlist', '-o', output],
  ...['--progress', '--newline', '--progress-template', PROGRESS_TEMPLATE],
  // A stream that is still live would be downloaded half-finished (and grows for hours).
  ...['--match-filter', '!is_live'],
  ...['--print', 'after_move:duration', '--print', 'after_move:filepath', url],
];

// yt-dlp resumes an HLS .part whose .ytdl record is lost or corrupt from the first fragment and
// appends the whole stream to what was saved: a 7.4 h VOD came out as 12.7 h of audio, and Shorts
// past 7.4 h pointed at video that doesn't exist (2026-10-31). Twitch segments are 10 s; this is
// well above any honest difference between yt-dlp's duration and the file's. Only a resumed
// download is checked: a fresh one can't be doubled, and a Twitch audio file honestly ran 61+ s
// past its listed duration and was deleted on every try (2026-11-19).
const DOUBLED_SLACK_S = 60;

const field = (value = 'NA') => (value === 'NA' ? null : Number(value));
const gb = (bytes: number) => (bytes / 1e9).toFixed(1);

// A yt-dlp progress line (PROGRESS_TEMPLATE) as a fraction and words; null for any other line.
export function parseDownloadProgress(line: string): { fraction: number; detail: string } | null {
  const [tag, done, total, estimate, eta] = line.trim().split(' ');
  const bytes = field(done);
  const size = field(total) ?? field(estimate);
  if (tag !== PROGRESS || bytes === null || !size) {
    return null;
  }
  const left = field(eta);
  const time = left === null ? '' : `, about ${formatDuration(left)} left`;
  return {
    fraction: Math.min(bytes / size, 1),
    detail: `${gb(bytes)} of ${gb(size)} GB${time}`,
  };
}

const DurationSchema = z.object({ format: z.object({ duration: z.string() }) });

export async function durationOf(ctx: WorkerContext, path: string): Promise<number> {
  const args = ['-v', 'error', '-of', 'json', '-show_entries', 'format=duration', path];
  const { stdout } = await runChecked(ctx.run, 'ffprobe', args, { timeoutMs: MINUTE });
  return Number(DurationSchema.parse(JSON.parse(stdout)).format.duration);
}

// The saved file, or null (deleted) when a resumed download is longer than the stream.
async function saveOnce(ctx: WorkerContext, url: string, jobDir: string, request: DownloadRequest) {
  const resumed = (await readdir(jobDir)).some((name) => name.includes('.part'));
  const onLine = (line: string) => {
    const progress = parseDownloadProgress(line);
    if (progress) {
      ctx.progress?.(progress.fraction, progress.detail);
    }
  };
  // A long 1080p60 stream is 20+ GB; an hour cut slower connections off mid-download.
  const options = { cwd: jobDir, timeoutMs: 240 * MINUTE, onLine };
  const result = await runYtDlp(ctx, ytDlpArgs(url, request), options);
  const name = lastLine(result.stdout);
  if (!name) {
    // yt-dlp skips a live stream quietly (--match-filter), so no file is the usual reason.
    throw new ProcessError(
      'Nothing was downloaded: the stream may still be live. Try again when it ends.',
    );
  }
  const path = resolve(jobDir, name);
  if (!resumed) {
    return path;
  }
  // NA (unknown duration) gives NaN: nothing to compare with.
  const expectedS = Number(result.stdout.trim().split('\n').at(-2));
  const savedS = await durationOf(ctx, path);
  if (!Number.isFinite(expectedS) || savedS <= expectedS + DOUBLED_SLACK_S) {
    return path;
  }
  ctx.log(
    `yt-dlp saved ${formatDuration(savedS)} of a ${formatDuration(expectedS)} stream (a resumed download started over): deleting it`,
  );
  await rm(path);
  return null;
}

export async function download(
  ctx: WorkerContext,
  url: string,
  jobDir: string,
  request: DownloadRequest = WHOLE_VIDEO,
): Promise<string> {
  // The deleted file leaves no .part behind, so the second try starts clean.
  const path =
    (await saveOnce(ctx, url, jobDir, request)) ?? (await saveOnce(ctx, url, jobDir, request));
  if (!path) {
    throw new ProcessError('The download came out longer than the stream twice; retry the job');
  }
  return path;
}

const FfprobeSchema = z.object({
  streams: z.array(
    z.looseObject({
      codec_type: z.string(),
      channels: z.number().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      r_frame_rate: z.string().optional(),
      avg_frame_rate: z.string().optional(),
      side_data_list: z.array(z.looseObject({ rotation: z.number().optional() })).optional(),
    }),
  ),
  format: z.looseObject({ duration: z.string() }),
});

const rate = (fraction = '0/0') => {
  const [num = 0, den = 0] = fraction.split('/').map(Number);
  return den ? num / den : 0;
};

type Probe = Omit<SourceInfo, 'reencoded'> & { readonly reencodeReason: string | null };

export function parseProbe(json: string): Probe {
  const probe = FfprobeSchema.parse(JSON.parse(json));
  const video = probe.streams.find((stream) => stream.codec_type === 'video');
  if (!video?.width || !video.height) {
    throw new ProcessError('The source has no video stream');
  }
  // Every later step needs sound (the transcript is the edit's index). A stream with no channels is
  // declared but empty: a live recording whose audio input died keeps writing video like this.
  if (!probe.streams.some((s) => s.codec_type === 'audio' && (s.channels ?? 0) > 0)) {
    throw new ProcessError('The source has no audio track');
  }
  const nominal = rate(video.r_frame_rate);
  const average = rate(video.avg_frame_rate);
  const rotated = video.side_data_list?.some((data) => (data.rotation ?? 0) % 360 !== 0);
  const vfr = nominal > 0 && Math.abs(nominal - average) / nominal > 0.01;
  return {
    durationS: Number(probe.format.duration),
    width: video.width,
    height: video.height,
    fps: Math.round(nominal * 1000) / 1000,
    // Both break later steps on a plain remux: VFR drifts A/V after cuts, and rotation metadata
    // makes the stored frame size differ from the decoded one.
    reencodeReason: vfr ? 'variable frame rate' : rotated ? 'rotated video' : null,
  };
}

export const probe = async (ctx: Pick<WorkerContext, 'run'>, path: string) => {
  const args = [
    ...['-v', 'error', '-of', 'json', '-show_entries'],
    'stream=codec_type,channels,width,height,r_frame_rate,avg_frame_rate:stream_side_data=rotation:format=duration',
    path,
  ];
  return parseProbe((await runChecked(ctx.run, 'ffprobe', args, { timeoutMs: MINUTE })).stdout);
};

// Re-encoding also applies any rotation, so the output frames are upright.
export const encodeArgs = (
  input: string,
  encoder: 'h264_nvenc' | 'libx264',
  sourceFps: number,
  output = 'source.mp4',
) => [
  ...['-y', '-i', input, '-map', '0:v:0', '-map', '0:a:0'],
  ...['-fps_mode', 'cfr', '-r', `${outputFps(sourceFps)}`],
  ...(encoder === 'h264_nvenc'
    ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-cq', '19']
    : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18']),
  ...['-c:a', 'aac', '-b:a', '192k', output],
];

// No +faststart here or above: it rewrites the whole file (11 GB for a 3 h stream) to move the index
// to the front, which only web playback needs; source.mp4 is read locally.
const remuxArgs = (input: string) => [
  ...['-y', '-i', input, '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', 'source.mp4'],
];

async function normalize(ctx: WorkerContext, input: string, jobDir: string, source: Probe) {
  const options = { cwd: jobDir, timeoutMs: 120 * MINUTE };
  const { reencodeReason: reason, fps } = source;
  if (!reason) {
    await runChecked(ctx.run, 'ffmpeg', remuxArgs(input), options);
    return;
  }
  ctx.log(`${reason}: re-encoding to constant ${outputFps(fps)} fps`);
  try {
    await runChecked(ctx.run, 'ffmpeg', encodeArgs(input, 'h264_nvenc', fps), options);
  } catch (error) {
    ctx.log(`NVENC encode failed, using libx264: ${String(error)}`);
    await runChecked(ctx.run, 'ffmpeg', encodeArgs(input, 'libx264', fps), options);
  }
}

export async function fetchStep(source: string, ctx: WorkerContext): Promise<Step> {
  const local = isUrl(source) ? undefined : await stat(source);
  const stamp = local ? `${resolve(source)}|${local.size}|${local.mtimeMs}` : source;
  return {
    name: 'fetch',
    version: 1,
    params: { stamp },
    inputs: [],
    outputs: ['source.mp4', 'probe.json'],
    run: async (jobDir) => {
      const input = local ? resolve(source) : await download(ctx, source, jobDir);
      const original = await probe(ctx, input);
      // yt-dlp's mp4 already holds just the chosen video and audio: renaming it saves a full copy.
      if (!local && !original.reencodeReason && extname(input) === '.mp4') {
        await rename(input, join(jobDir, 'source.mp4'));
      } else {
        await normalize(ctx, input, jobDir, original);
        if (!local) {
          await rm(input);
        }
      }
      const { reencodeReason: _unused, ...info } = await probe(ctx, join(jobDir, 'source.mp4'));
      const sourceInfo: SourceInfo = { ...info, reencoded: original.reencodeReason !== null };
      await writeJson(join(jobDir, 'probe.json'), sourceInfo);
    },
  };
}
