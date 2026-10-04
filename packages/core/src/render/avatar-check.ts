// A VTuber sometimes moves her avatar out of its usual corner (for a cutscene or a menu), and the
// stream layout would then show an empty patch of game. Face detection does not see anime faces,
// so the cam box's colours are compared with the avatar's usual look instead: the most typical of
// frames sampled across the video the job has (the whole stream, or its downloaded stretches).
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { CamBox, Piece } from '@snipster/shared';
import { locate, spreadTimes, type VideoAt } from '../media/sections.ts';
import { readVideoIndex } from '../media/video-index.ts';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';

const SIDE = 32;
const SAMPLES = 30;
// Median L1 distance between colour histograms (0–2). Measured 2026-09-30: Shorts with the avatar
// in place 0.2–0.75, with the avatar moved away 1.1–1.4 (the eval's VTuber streams).
const MOVED = 0.95;
const FRAME_FILE = 'shorts/cam-check.rgb';

export const camFrameArgs = (cam: CamBox, at: VideoAt, output: string) => [
  ...['-v', 'error', '-y', '-ss', at.seekS.toFixed(3), '-i', at.file, '-frames:v', '1'],
  ...['-vf', `crop=iw*${cam.w}:ih*${cam.h}:iw*${cam.x}:ih*${cam.y},scale=${SIDE}:${SIDE}`],
  ...['-f', 'rawvideo', '-pix_fmt', 'rgb24', output],
];

// 4 levels per channel = 64 bins, as shares of the pixels.
export function colorHistogram(rgb: Uint8Array): number[] {
  const bins = new Array<number>(64).fill(0);
  const pixels = Math.floor(rgb.length / 3);
  for (let i = 0; i < pixels * 3; i += 3) {
    const bin = ((rgb[i] ?? 0) >> 6) * 16 + ((rgb[i + 1] ?? 0) >> 6) * 4 + ((rgb[i + 2] ?? 0) >> 6);
    bins[bin] = (bins[bin] ?? 0) + 1;
  }
  return bins.map((count) => (pixels ? count / pixels : 0));
}

export const histogramDistance = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, value, i) => sum + Math.abs(value - (b[i] ?? 0)), 0);

// The sample closest to all others: the avatar, since it sits in its box most of the stream.
export function typical(histograms: readonly (readonly number[])[]): readonly number[] {
  const cost = (h: readonly number[]) =>
    histograms.reduce((sum, other) => sum + histogramDistance(h, other), 0);
  return [...histograms].sort((a, b) => cost(a) - cost(b))[0] ?? [];
}

export function avatarMoved(distances: readonly number[]): boolean {
  const sorted = [...distances].sort((a, b) => a - b);
  return (sorted[Math.floor(sorted.length / 2)] ?? 0) > MOVED;
}

// Returns a check for one Short's pieces: true when the avatar is away from its box.
export async function avatarChecker(ctx: WorkerContext, jobDir: string, cam: CamBox) {
  const { sections } = await readVideoIndex(jobDir);
  const histogramAt = async (t: number) => {
    const args = camFrameArgs(cam, locate(sections, t, t), FRAME_FILE);
    await runChecked(ctx.run, 'ffmpeg', args, { cwd: jobDir, timeoutMs: 60_000 });
    const rgb = await readFile(join(jobDir, FRAME_FILE));
    await rm(join(jobDir, FRAME_FILE));
    return colorHistogram(rgb);
  };
  const samples: number[][] = [];
  for (const t of spreadTimes(sections, SAMPLES)) {
    samples.push(await histogramAt(t));
  }
  const usual = typical(samples);
  return async (pieces: readonly Piece[]) => {
    const distances: number[] = [];
    for (const piece of pieces) {
      distances.push(
        histogramDistance(await histogramAt((piece.srcStart + piece.srcEnd) / 2), usual),
      );
    }
    return avatarMoved(distances);
  };
}
