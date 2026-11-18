import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Piece, RenderEdl } from '@snipster/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runProcess } from '../proc.ts';
import { installFont, renderShort } from './shorts.ts';

// Real ffmpeg render of every layout on a generated test clip (no fixture video). Skipped where
// ffmpeg with libass is not installed.
async function hasFfmpegWithLibass(): Promise<boolean> {
  try {
    const result = await runProcess('ffmpeg', ['-hide_banner', '-filters'], { timeoutMs: 20_000 });
    return /\sass\s/.test(result.stdout);
  } catch {
    return false;
  }
}
const available = await hasFfmpegWithLibass();

const piece = (srcStart: number, srcEnd: number, extra: Partial<Piece>): Piece => ({
  input: 0,
  srcStart,
  srcEnd,
  layout: 'single',
  crops: [{ x: 656, y: 0, w: 606, h: 1080 }],
  zoom: 1,
  captionY: 1340,
  hookY: 1060,
  ...extra,
});

const edl: RenderEdl = {
  source: { width: 1920, height: 1080 },
  fps: 30,
  action: true,
  inputs: [
    { srcStart: 6, srcEnd: 8 },
    { srcStart: 0, srcEnd: 5 },
  ],
  pieces: [
    piece(6, 8, { input: 0 }),
    piece(0, 1.5, { input: 1, zoom: 1.1 }),
    piece(1.5, 3, {
      input: 1,
      layout: 'split',
      crops: [
        { x: 0, y: 0, w: 900, h: 800 },
        { x: 1000, y: 200, w: 900, h: 800 },
      ],
      captionY: 960,
    }),
    piece(3, 4, {
      input: 1,
      layout: 'stream',
      crops: [
        { x: 454, y: 0, w: 1012, h: 1080 },
        { x: 1500, y: 800, w: 400, h: 284 },
      ],
      captionY: 1152,
    }),
    piece(4, 4.5, { input: 1, layout: 'fallback', crops: [], captionY: 1450 }),
    // Game-first (an action Short): a 1080×1344 game panel over a 1080×576 cam strip, panning
    // and pushing in on a beat.
    piece(4.5, 5, {
      input: 1,
      layout: 'stream',
      pan: [
        { clipT: 0, x: 527 },
        { clipT: 0.3, x: 600 },
        { clipT: 0.5, x: 600 },
      ],
      punch: [0.1],
      crops: [
        { x: 527, y: 0, w: 866, h: 1080 },
        { x: 1500, y: 800, w: 400, h: 214 },
      ],
      captionY: 1344,
    }),
  ],
  captions: [
    { text: 'Nobody', start: 0.2, end: 0.6, lineStart: true },
    { text: 'expected', start: 0.6, end: 1.1, lineStart: false },
    { text: 'this.', start: 1.1, end: 1.6, lineStart: false },
  ],
  hookText: 'Watch what happens',
  narration: [],
  overlays: [],
  durationS: 7,
  thumbnailS: 0.5,
  meta: { title: 'T', description: '', hashtags: [] },
};

let jobDir = '';
beforeAll(async () => {
  if (!available) {
    return;
  }
  jobDir = await mkdtemp(join(tmpdir(), 'snipster-render-'));
  const lavfi = (source: string) => ['-f', 'lavfi', '-i', source];
  await runProcess('ffmpeg', [
    ...['-y', '-v', 'error', ...lavfi('testsrc2=size=1920x1080:rate=30:duration=10')],
    ...[...lavfi('sine=frequency=440:duration=10'), '-c:v', 'libx264', '-preset', 'ultrafast'],
    ...['-c:a', 'aac', '-shortest', join(jobDir, 'source.mp4')],
  ]);
  await runProcess('ffmpeg', [
    '-y',
    '-v',
    'error',
    ...lavfi('sine=frequency=440:duration=10:sample_rate=48000'),
    join(jobDir, 'audio_48k.wav'),
  ]);
  // A local file's job: the whole 10 s source.mp4 is its video.
  const probe = { durationS: 10, width: 1920, height: 1080, fps: 30, reencoded: false };
  await writeFile(join(jobDir, 'probe.json'), JSON.stringify(probe));
  await mkdir(join(jobDir, 'shorts'));
  await mkdir(join(jobDir, 'narration'));
  // A narration clip as the narrate step saves it: a mono FLAC at Breeze's 24 kHz.
  await runProcess('ffmpeg', [
    ...['-y', '-v', 'error', ...lavfi('sine=frequency=220:duration=1.5:sample_rate=24000')],
    join(jobDir, 'narration', 'a.flac'),
  ]);
  await mkdir(join(jobDir, 'music'));
  await runProcess('ffmpeg', [
    ...['-y', '-v', 'error', ...lavfi('sine=frequency=110:duration=4:sample_rate=48000')],
    join(jobDir, 'music', 'bed.wav'),
  ]);
  await installFont(jobDir);
}, 120_000);

afterAll(async () => {
  if (jobDir) {
    await rm(jobDir, { recursive: true, force: true });
  }
});

describe.runIf(available)('renderShort (ffmpeg)', () => {
  it('renders every layout into a 1080×1920, 30 fps Short of the planned length, with audio', async () => {
    const ctx = { run: runProcess, workerDir: '', ytDlp: '', log: () => {} };
    await renderShort(ctx, jobDir, '01', edl);
    const probe = await runProcess('ffprobe', [
      ...['-v', 'error', '-of', 'json', '-show_entries'],
      ...[
        'stream=codec_type,width,height,r_frame_rate:format=duration',
        join(jobDir, 'shorts', '01.mp4'),
      ],
    ]);
    const info = JSON.parse(probe.stdout);
    const video = info.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
    expect(video).toMatchObject({ width: 1080, height: 1920, r_frame_rate: '30/1' });
    expect(info.streams.some((s: { codec_type: string }) => s.codec_type === 'audio')).toBe(true);
    expect(Number(info.format.duration)).toBeCloseTo(7, 0);
    // The clean copy (16e) comes out of the same run.
    expect(existsSync(join(jobDir, 'shorts', '01.clean.mp4'))).toBe(true);
  }, 180_000);

  it('does mix a narration clip over the ducked stream and keeps the planned length', async () => {
    const ctx = { run: runProcess, workerDir: '', ytDlp: '', log: () => {} };
    const narrated = {
      ...edl,
      narration: [{ file: 'narration/a.flac', start: 2, durationS: 1.5 }],
    };
    await renderShort(ctx, jobDir, '02', narrated);
    const probe = await runProcess('ffprobe', [
      ...['-v', 'error', '-of', 'json', '-show_entries', 'format=duration'],
      join(jobDir, 'shorts', '02.mp4'),
    ]);
    expect(Number(JSON.parse(probe.stdout).format.duration)).toBeCloseTo(7, 0);
  }, 180_000);

  it('does loop a music bed shorter than the Short under it and keeps the planned length', async () => {
    const ctx = { run: runProcess, workerDir: '', ytDlp: '', log: () => {} };
    const bed = { file: 'music/bed.wav', offsetS: 2.5, lufs: -20 };
    await writeFile(join(jobDir, 'music.json'), JSON.stringify({ shorts: { '03': bed } }));
    await renderShort(ctx, jobDir, '03', edl);
    await rm(join(jobDir, 'music.json'));
    const probe = await runProcess('ffprobe', [
      ...['-v', 'error', '-of', 'json', '-show_entries', 'format=duration'],
      join(jobDir, 'shorts', '03.mp4'),
    ]);
    expect(Number(JSON.parse(probe.stdout).format.duration)).toBeCloseTo(7, 0);
  }, 180_000);

  it('does blur a tease and hold a frozen frame in silence, both streams 1.5 s longer', async () => {
    const ctx = { run: runProcess, workerDir: '', ytDlp: '', log: () => {} };
    const [tease, setup, ...rest] = edl.pieces;
    if (!tease || !setup) {
      throw new Error('the test EDL has pieces');
    }
    const formatted = {
      ...edl,
      pieces: [{ ...tease, blur: true }, { ...setup, freezeS: 1.5 }, ...rest],
      durationS: 8.5,
    };
    await renderShort(ctx, jobDir, '04', formatted);
    const probe = await runProcess('ffprobe', [
      ...['-v', 'error', '-of', 'json', '-show_entries', 'stream=codec_type,duration'],
      join(jobDir, 'shorts', '04.mp4'),
    ]);
    const streams: { duration: string }[] = JSON.parse(probe.stdout).streams;
    for (const stream of streams) {
      expect(Number(stream.duration)).toBeCloseTo(8.5, 0);
    }
  }, 180_000);
});
