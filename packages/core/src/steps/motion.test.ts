import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Piece, RenderEdl } from '@snipster/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProcessError } from '../errors.ts';
import { runProcess } from '../proc.ts';
import { followAction, greyArgs } from './motion.ts';

describe('greyArgs', () => {
  it('decodes a piece to raw 10 fps grey frames of the given size', () => {
    const args = greyArgs(
      { file: 'video/01.mp4', seekS: 12.5 },
      3.25,
      { width: 320, height: 180 },
      'g',
    );
    expect(args).toEqual([
      ...['-y', '-hide_banner', '-loglevel', 'error'],
      ...['-ss', '12.500', '-t', '3.250', '-i', 'video/01.mp4', '-an'],
      ...['-vf', 'fps=10,scale=320:180,format=gray', '-f', 'rawvideo', 'g'],
    ]);
  });
});

async function hasFfmpeg(): Promise<boolean> {
  try {
    return (await runProcess('ffmpeg', ['-version'], { timeoutMs: 20_000 })).code === 0;
  } catch {
    return false;
  }
}
const available = await hasFfmpeg();

const piece: Piece = {
  input: 0,
  srcStart: 0,
  srcEnd: 4,
  layout: 'stream',
  crops: [
    { x: 454, y: 0, w: 1012, h: 1080 },
    { x: 0, y: 0, w: 400, h: 214 },
  ],
  zoom: 1,
  captionY: 1344,
  hookY: 150,
};
const edl: RenderEdl = {
  source: { width: 1920, height: 1080 },
  fps: 30,
  action: true,
  inputs: [{ srcStart: 0, srcEnd: 4 }],
  pieces: [piece],
  captions: [],
  hookText: null,
  narration: [],
  overlays: [],
  durationS: 4,
  thumbnailS: 1,
  meta: { title: 'T', description: '', hashtags: [] },
};
const shots = { shots: [{ index: 0, start: 0, end: 4 }] };

let jobDir = '';
beforeAll(async () => {
  if (!available) {
    return;
  }
  jobDir = await mkdtemp(join(tmpdir(), 'snipster-motion-'));
  // A white block moving along the right edge of a still black frame.
  const graph =
    'color=black:s=1920x1080:d=4[bg];color=white:s=120x120:d=4[fg];' +
    '[bg][fg]overlay=x=1600+50*t:y=500,format=yuv420p';
  await runProcess('ffmpeg', [
    ...['-y', '-v', 'error', '-filter_complex', graph, '-r', '30'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', join(jobDir, 'source.mp4')],
  ]);
  const probe = { durationS: 4, width: 1920, height: 1080, fps: 30, reencoded: false };
  await writeFile(join(jobDir, 'probe.json'), JSON.stringify(probe));
  await mkdir(join(jobDir, 'shorts'));
}, 60_000);

afterAll(async () => {
  if (jobDir) {
    await rm(jobDir, { recursive: true, force: true });
  }
});

describe.runIf(available)('followAction (ffmpeg)', () => {
  const ctx = { run: runProcess, workerDir: '', ytDlp: '', log: () => {} };

  it('pans the game crop onto a block moving outside it', async () => {
    const [panned] = (await followAction(ctx, jobDir, { nn: '01', edl, shots })).pieces;
    const last = panned?.pan?.at(-1);
    // The crop's right edge reaches the block (x 1600–1920), and stays inside the frame.
    expect(last?.x ?? 0).toBeGreaterThan(1600 - 1012);
    expect(last?.x ?? 0).toBeLessThanOrEqual(1920 - 1012);
  }, 60_000);

  it('does reuse the saved pans when the pieces are the same', async () => {
    const run = () => Promise.reject(new ProcessError('ffmpeg must not run again'));
    const again = await followAction({ ...ctx, run }, jobDir, { nn: '01', edl, shots });
    expect(again.pieces[0]?.pan?.length).toBeGreaterThan(0);
  });
});
