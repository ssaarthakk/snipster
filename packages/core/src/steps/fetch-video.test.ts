import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MediaError } from '../errors.ts';
import { ALIGN_RATE } from '../media/align.ts';
import type { Runner, RunResult } from '../proc.ts';
import { fetchSections, rawAudioArgs } from './fetch-video.ts';
import { stepContext } from './test-job.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

// The stream's audio at any sample: repeatable noise, so a piece can be found in it.
const noiseAt = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43_758.5453;
  return x - Math.floor(x) - 0.5;
};
const pcm = (fromS: number, seconds: number) =>
  Buffer.from(
    Int16Array.from({ length: Math.round(seconds * ALIGN_RATE) }, (_, k) =>
      Math.round(noiseAt(Math.round(fromS * ALIGN_RATE) + k) * 20_000),
    ).buffer,
  );

const arg = (args: readonly string[], flag: string) => args[args.indexOf(flag) + 1] ?? '';
// A section starts this much before the time asked for (it is cut at a keyframe).
const EARLY_S = 0.4;

type Options = {
  readonly vfr?: boolean;
  readonly unrelated?: boolean;
  // The section's first seconds are silent (a muted stretch); later its sound is the stream's.
  readonly silentStart?: boolean;
  // yt-dlp fails for the section asked to start here.
  readonly failAt?: number;
  // yt-dlp ends the section early but still succeeds.
  readonly cutShort?: boolean;
};

const done = (stdout = ''): RunResult => ({ code: 0, stdout, stderr: '' });

// ffprobe's answer for a section: 60 fps, or variable (nominal 30, average 25).
const probed = (vfr: boolean, cutShort: boolean) => {
  const video = { codec_type: 'video', width: 1920, height: 1080 };
  const rates = vfr
    ? { r_frame_rate: '30/1', avg_frame_rate: '25/1' }
    : { r_frame_rate: '60/1', avg_frame_rate: '60/1' };
  const duration = cutShort ? '120.0' : '300.4';
  const streams = [
    { ...video, ...rates },
    { codec_type: 'audio', channels: 2 },
  ];
  return done(JSON.stringify({ streams, format: { duration } }));
};

// yt-dlp, ffprobe and ffmpeg (the process boundary), simulating one stream.
function stream(jobDir: string, options: Options = {}) {
  const { vfr = false, unrelated = false, silentStart = false, failAt, cutShort = false } = options;
  const asked = new Map<string, number>();
  const calls: string[][] = [];
  const download = (args: readonly string[]) => {
    const from = Number(arg(args, '--download-sections').slice(1).split('-')[0]);
    if (from === failAt) {
      return { code: 1, stdout: '', stderr: 'ERROR: unable to download' };
    }
    const file = join(jobDir, arg(args, '-o').replace('%(ext)s', 'mp4'));
    writeFileSync(file, 'video');
    asked.set(file, from);
    return done(`${file}
`);
  };
  const ffmpeg = (args: readonly string[]) => {
    const out = args.at(-1) ?? '';
    const input = join(jobDir, arg(args, '-i'));
    if (!args.includes('s16le')) {
      writeFileSync(join(jobDir, out), 'video');
      return done();
    }
    const seconds = Number(arg(args, '-t'));
    const into = args.includes('-ss') ? Number(arg(args, '-ss')) : 0;
    if (input.endsWith('audio.wav')) {
      writeFileSync(out, pcm(into, seconds));
    } else if (silentStart && into === 0) {
      writeFileSync(out, Buffer.alloc(Math.round(seconds * ALIGN_RATE) * 2));
    } else {
      writeFileSync(
        out,
        pcm((asked.get(input) ?? 0) - EARLY_S + into + (unrelated ? 777 : 0), seconds),
      );
    }
    return done();
  };
  const run: Runner = async (command, args) => {
    calls.push([command, ...args]);
    if (command === 'yt-dlp') {
      return args.includes('--download-sections') ? download(args) : done('Updated yt-dlp');
    }
    return command === 'ffprobe' ? probed(vfr, cutShort) : ffmpeg(args);
  };
  return { run, calls };
}

function jobDir() {
  const dir = mkdtempSync(join(tmpdir(), 'snipster-video-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'video'));
  writeFileSync(join(dir, 'audio.wav'), '');
  return dir;
}

const ranges = [
  { start: 990, end: 1290 },
  { start: 4000, end: 4300 },
];

describe('rawAudioArgs', () => {
  it('reads mono 8 kHz samples timed from the file’s own zero', () => {
    const args = rawAudioArgs({ input: 'audio.wav', fromS: 980, seconds: 40 }, 'ref.raw');
    expect(args.join(' ')).toBe(
      '-v error -y -ss 980.000 -t 40.000 -i audio.wav -vn -ac 1 -ar 8000 -af aresample=async=1:first_pts=0 -f s16le ref.raw',
    );
    expect(rawAudioArgs({ input: 'video/00.mp4', seconds: 20 }, 'a.raw')).not.toContain('-ss');
  });
});

describe('fetchSections', () => {
  it('downloads each range at up to 1440p and finds its exact start from its sound', async () => {
    const dir = jobDir();
    const { run, calls } = stream(dir);
    const sections = await fetchSections(stepContext(run), 'https://v/1', dir, ranges);
    expect(sections.map((s) => s.file)).toEqual(['video/00.mp4', 'video/01.mp4']);
    expect(sections[0]?.start).toBeCloseTo(990 - EARLY_S, 3);
    expect(sections[1]?.start).toBeCloseTo(4000 - EARLY_S, 3);
    expect(sections[1]?.end).toBeCloseTo(4000 - EARLY_S + 300.4, 3);
    const download = calls.find((c) => c.includes('--download-sections')) ?? [];
    // Twitch: one HLS stream with sound. YouTube: its HLS H.264 video and HLS audio, never the
    // single-file formats, which seek over a throttled download (checked 2026-10-04).
    expect(arg(download, '-f')).toBe(
      'b[protocol^=m3u8][height<=1440]/bv*[protocol^=m3u8][height<=1440][vcodec^=avc1]+ba[protocol^=m3u8]/bv*[protocol^=m3u8][height<=1440]+ba[protocol^=m3u8]',
    );
    expect(arg(download, '--download-sections')).toBe('*990-1290');
    // Real-sized sound matching (about 0.7 s per section), slower when the whole suite runs.
  }, 60_000);

  it('reads the video page once however many sections it downloads', async () => {
    const dir = jobDir();
    const { run, calls } = stream(dir);
    await fetchSections(stepContext(run), 'https://v/1', dir, ranges);
    // Each page read counts toward YouTube's 429 rate limit (2026-10-20).
    expect(calls.filter((c) => c.includes('https://v/1'))).toEqual([
      ['yt-dlp', '--dump-single-json', '--no-playlist', 'https://v/1'],
    ]);
    const sections = calls.filter((c) => c.includes('--download-sections'));
    expect(sections.map((c) => arg(c, '--load-info-json'))).toEqual([
      'video/info.json',
      'video/info.json',
    ]);
  }, 60_000);

  it('refuses a section whose sound does not match the stream', async () => {
    const dir = jobDir();
    const { run } = stream(dir, { unrelated: true });
    await expect(fetchSections(stepContext(run), 'https://v/1', dir, ranges)).rejects.toThrow(
      MediaError,
    );
  }, 60_000);

  it('refuses a section the download ended early', async () => {
    const dir = jobDir();
    const { run } = stream(dir, { cutShort: true });
    await expect(fetchSections(stepContext(run), 'https://v/1', dir, ranges)).rejects.toThrow(
      /stopped early \(120 of 300 s\)/,
    );
  });

  it('places a section that starts silent by a later stretch of its sound', async () => {
    const dir = jobDir();
    const { run } = stream(dir, { silentStart: true });
    const [section] = await fetchSections(stepContext(run), 'https://v/1', dir, ranges.slice(0, 1));
    expect(section?.start).toBeCloseTo(990 - EARLY_S, 3);
  }, 60_000);

  it('starts no more sections after one fails, and waits for the running ones', async () => {
    const dir = jobDir();
    const { run, calls } = stream(dir, { failAt: 1000 });
    const five = [0, 1, 2, 3, 4].map((i) => ({ start: 1000 + i * 1000, end: 1300 + i * 1000 }));
    await expect(fetchSections(stepContext(run), 'https://v/1', dir, five)).rejects.toThrow();
    // Sections asked for (a failing one is retried after updating yt-dlp).
    const sections = () =>
      new Set(calls.filter((c) => c.includes('--download-sections')).map((c) => c.join(' '))).size;
    const after = sections();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(sections()).toBe(after);
    expect(after).toBeLessThan(5);
  }, 60_000);

  it('re-encodes a section with a variable frame rate to a constant one', async () => {
    const dir = jobDir();
    const { run, calls } = stream(dir, { vfr: true });
    await fetchSections(stepContext(run), 'https://v/1', dir, ranges.slice(0, 1));
    const encode = calls.find((c) => c[0] === 'ffmpeg' && c.includes('-fps_mode')) ?? [];
    expect(encode.at(-1)).toBe('video/00.cfr.mp4');
    expect(readFileSync(join(dir, 'video', '00.mp4'), 'utf8')).toBe('video');
  }, 60_000);
});
