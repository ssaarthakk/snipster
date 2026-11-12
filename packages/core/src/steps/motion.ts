// The game crop follows the action in an action Short (13i), run at render time like camfind. Each
// stream piece is decoded to small grey frames (a file: proc.ts reads stdout as text), the motion
// in them gives action centres (framing/motion.ts), and a tripod camera turns those into pan keys
// (framing/tripod.ts). Kept per Short while its pieces are the same.
import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type Box,
  MotionFileSchema,
  type PanKey,
  type Piece,
  type RenderEdl,
  type Shots,
} from '@snipster/shared';
import { shotAt } from '../edl/compile.ts';
import { even } from '../edl/reframe.ts';
import { actionCentres, type Size } from '../framing/motion.ts';
import { panKeys, SAMPLE_S, tripod } from '../framing/tripod.ts';
import { readJson, writeJson } from '../json-file.ts';
import { locate, type VideoAt } from '../media/sections.ts';
import { readVideoIndex } from '../media/video-index.ts';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';

const GREY_W = 320;
// The cam crop is only part of the cam box; its edges still move with the streamer.
const MASK_PAD = 0.2;
const TIMEOUT_MS = 5 * 60_000;
// Part of the cache key: bump it when a motion or tripod constant changes.
const MOTION_VERSION = 1;

const motionFile = (nn: string) => `shorts/${nn}.motion.json`;

export const greyArgs = (video: VideoAt, durationS: number, size: Size, output: string) => [
  ...['-y', '-hide_banner', '-loglevel', 'error'],
  ...['-ss', video.seekS.toFixed(3), '-t', durationS.toFixed(3), '-i', video.file, '-an'],
  ...['-vf', `fps=${1 / SAMPLE_S},scale=${size.width}:${size.height},format=gray`],
  ...['-f', 'rawvideo', output],
];

type Decode = (piece: Piece) => Promise<Uint8Array[]>;

function greyDecoder(ctx: WorkerContext, jobDir: string, nn: string, size: Size): Decode {
  const file = `shorts/${nn}.motion.grey`;
  const frameBytes = size.width * size.height;
  const index = readVideoIndex(jobDir);
  return async (piece) => {
    const { sections } = await index;
    const video = locate(sections, piece.srcStart, piece.srcEnd);
    const args = greyArgs(video, piece.srcEnd - piece.srcStart, size, file);
    await runChecked(ctx.run, 'ffmpeg', args, { cwd: jobDir, timeoutMs: TIMEOUT_MS });
    const raw = await readFile(join(jobDir, file));
    await rm(join(jobDir, file));
    const count = Math.floor(raw.length / frameBytes);
    return Array.from({ length: count }, (_, i) =>
      raw.subarray(i * frameBytes, (i + 1) * frameBytes),
    );
  };
}

const padded = (b: Box, scale: number): Box => ({
  x: (b.x - MASK_PAD * b.w) * scale,
  y: (b.y - MASK_PAD * b.h) * scale,
  w: (1 + 2 * MASK_PAD) * b.w * scale,
  h: (1 + 2 * MASK_PAD) * b.h * scale,
});

// Action centres (source px) at each grey frame of a stream piece.
async function pieceCentres(piece: Piece, edl: RenderEdl, decode: Decode, size: Size) {
  const [content, cam] = piece.crops;
  if (!content || !cam) {
    return [];
  }
  const scale = size.width / edl.source.width;
  const view = {
    cropW: content.w * scale,
    baseX: (content.x + content.w / 2) * scale,
    mask: padded(cam, scale),
  };
  return actionCentres(await decode(piece), size, view).map((x) => x / scale);
}

// Pieces the crop pans across without a cut of its own: the same input, shot and crop width.
const continues = (a: Piece | undefined, b: Piece, shots: Shots) =>
  a?.layout === 'stream' &&
  a.input === b.input &&
  a.crops[0]?.w === b.crops[0]?.w &&
  shotAt(shots, a.srcStart) === shotAt(shots, b.srcStart);

async function trackPieces(edl: RenderEdl, shots: Shots, decode: Decode, size: Size) {
  const pans: (PanKey[] | null)[] = edl.pieces.map(() => null);
  let run: { i: number; piece: Piece; centres: number[] }[] = [];
  // The tripod runs over each stretch of continuing pieces, then each piece gets its keys.
  const flush = () => {
    const cropW = run[0]?.piece.crops[0]?.w ?? 0;
    const smooth = tripod(
      run.flatMap((r) => r.centres),
      { cropW, frameW: edl.source.width },
    );
    for (const { i, piece, centres } of run) {
      const keys = panKeys(smooth.splice(0, centres.length), cropW);
      pans[i] = keys.every((k) => k.x === piece.crops[0]?.x) ? null : keys;
    }
    run = [];
  };
  for (const [i, piece] of edl.pieces.entries()) {
    if (piece.layout !== 'stream') {
      continue;
    }
    if (!continues(edl.pieces[i - 1], piece, shots)) {
      flush();
    }
    run.push({ i, piece, centres: await pieceCentres(piece, edl, decode, size) });
  }
  flush();
  return pans;
}

type ActionShort = { readonly nn: string; readonly edl: RenderEdl; readonly shots: Shots };

// The EDL with a pan on each stream piece whose game crop should move.
export async function followAction(
  ctx: WorkerContext,
  jobDir: string,
  { nn, edl, shots }: ActionShort,
): Promise<RenderEdl> {
  const out = join(jobDir, motionFile(nn));
  const key = JSON.stringify([
    MOTION_VERSION,
    edl.pieces.map((p) => [
      p.input,
      p.srcStart,
      p.srcEnd,
      p.layout,
      p.crops,
      shotAt(shots, p.srcStart),
    ]),
  ]);
  const saved = existsSync(out) ? await readJson(out, MotionFileSchema) : null;
  const withPans = (pans: readonly (PanKey[] | null)[]) => ({
    ...edl,
    pieces: edl.pieces.map((p, i) => ({ ...p, ...(pans[i] && { pan: pans[i] }) })),
  });
  if (saved?.key === key) {
    return withPans(saved.pans);
  }
  const size = { width: GREY_W, height: even((GREY_W * edl.source.height) / edl.source.width) };
  const pans = await trackPieces(edl, shots, greyDecoder(ctx, jobDir, nn, size), size);
  await writeJson(out, { key, pans });
  return withPans(pans);
}
