// S9 render: compile each designed intent into a render EDL and render it with ffmpeg
// (product-plan §6 S9). A Short that fails to compile is skipped; the others still render.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AudioInfoSchema,
  type CamBox,
  type EdlIntent,
  EdlIntentSchema,
  FacesSchema,
  type RenderEdl,
  RenderEdlSchema,
  type ShortEntry,
  type Shorts,
  ShortsSchema,
  ShotsSchema,
  SourceInfoSchema,
  SpeakerMapSchema,
  TranscriptSchema,
} from '@snipster/shared';
import { type CompileInput, compileIntent } from '../edl/compile.ts';
import { EdlError } from '../errors.ts';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { locate } from '../media/sections.ts';
import { readVideoIndex, type VideoMode, videoInputs } from '../media/video-index.ts';
import { runChecked } from '../proc.ts';
import {
  AUDIO_SOURCE,
  type AudioSource,
  linkAudio,
  loudnessArgs,
  parseLoudness,
  WAV_48K,
} from '../render/audio.ts';
import { avatarChecker } from '../render/avatar-check.ts';
import { buildAss, CAPTION_FONT } from '../render/captions.ts';
import { type RenderFiles, renderArgs, thumbnailArgs } from '../render/graph.ts';
import type { WorkerContext } from '../worker.ts';
import { scanCams } from './camfind.ts';
import { intentFile } from './design.ts';

const MINUTE = 60_000;
// Snipster runs from the repo, so the bundled font is found relative to this file.
const FONT_FILE = fileURLToPath(
  new URL('../../../../assets/fonts/Montserrat-ExtraBold.ttf', import.meta.url),
);

// ffmpeg runs in the job folder and finds the bundled font at fonts/ (captions, contact sheets).
export async function installFont(jobDir: string): Promise<void> {
  await mkdir(join(jobDir, 'fonts'), { recursive: true });
  await copyFile(FONT_FILE, join(jobDir, 'fonts', 'Montserrat-ExtraBold.ttf'));
}

export const shortFile = (nn: string) => `shorts/${nn}.mp4`;
export const edlFile = (nn: string) => `shorts/${nn}.edl.json`;
// A review fix of the design's intent. It exists only while the Short's video was rendered from it,
// so the render step removes it before rendering the design again.
export const fixFile = (nn: string) => `shorts/${nn}.fix.json`;
// Each step after design writes the whole list again: render, then review (S10), then judge (S11).
export const SHORTS_LISTS = {
  rendered: 'shorts/rendered.json',
  reviewed: 'shorts/reviewed.json',
  judged: 'shorts/judged.json',
} as const;
// The latest list: judged, else reviewed, else rendered (null before render ran).
export async function latestShorts(jobDir: string): Promise<ShortEntry[] | null> {
  const { judged, reviewed, rendered } = SHORTS_LISTS;
  const latest = [judged, reviewed, rendered].find((file) => existsSync(join(jobDir, file)));
  return latest ? (await readJson(join(jobDir, latest), ShortsSchema)).shorts : null;
}

// The finished Shorts in rank order, each with the source spans it cuts: ratings are keyed by them.
export async function renderedShorts(jobDir: string) {
  const shorts = await latestShorts(jobDir);
  if (!shorts) {
    return null;
  }
  return Promise.all(
    shorts
      .filter((s) => s.error === null)
      .map(async (s) => {
        const edl = await readJson(join(jobDir, edlFile(s.nn)), RenderEdlSchema);
        return { ...s, spans: edl.inputs.map((i) => ({ start: i.srcStart, end: i.srcEnd })) };
      }),
  );
}

async function loadFrame(jobDir: string, cam: CamBox | null) {
  const [probe, faces, speakers, shots, transcript] = await Promise.all([
    readJson(join(jobDir, 'probe.json'), SourceInfoSchema),
    readJson(join(jobDir, 'faces.json'), FacesSchema),
    readJson(join(jobDir, 'speakers.json'), SpeakerMapSchema),
    readJson(join(jobDir, 'shots.json'), ShotsSchema),
    readJson(join(jobDir, 'transcript.json'), TranscriptSchema),
  ]);
  const [W, H] = [probe.width, probe.height];
  const streamCam = cam ? { x: cam.x * W, y: cam.y * H, w: cam.w * W, h: cam.h * H } : null;
  const streamAvatar = cam?.avatar === true;
  // Each Short's facecam scan is added once its source spans are known (shortRenderer).
  const frame = { width: W, height: H, faces, speakers, streamCam, streamAvatar, camSamples: [] };
  const input: Omit<CompileInput, 'intent'> = { frame, words: transcript.words, shots };
  return input;
}

// A full-mode job has its 48 kHz wav; a link's job reads its audio download (Phase 10), resampled,
// and denoised when the audio step found it noisy.
async function renderAudio(jobDir: string): Promise<AudioSource> {
  if (existsSync(join(jobDir, WAV_48K.file))) {
    return WAV_48K;
  }
  const info = await readJson(join(jobDir, 'audio.json'), AudioInfoSchema);
  return linkAudio(info.denoised ? info.noiseFloorDb : null);
}

export async function renderShort(ctx: WorkerContext, jobDir: string, nn: string, edl: RenderEdl) {
  const { sections } = await readVideoIndex(jobDir);
  const audio = await renderAudio(jobDir);
  const files: RenderFiles = {
    ass: `shorts/${nn}.ass`,
    fontsDir: 'fonts',
    output: shortFile(nn),
    videos: edl.inputs.map((input) => locate(sections, input.srcStart, input.srcEnd)),
    audio,
  };
  const options = { cwd: jobDir, timeoutMs: 20 * MINUTE };
  await writeJson(join(jobDir, edlFile(nn)), edl);
  await writeFile(join(jobDir, files.ass), buildAss(edl));
  const loudness = parseLoudness(
    (await runChecked(ctx.run, 'ffmpeg', loudnessArgs(edl, audio), options)).stderr,
  );
  try {
    await runChecked(ctx.run, 'ffmpeg', renderArgs(edl, files, loudness, 'h264_nvenc'), options);
  } catch (error) {
    ctx.log(`NVENC render failed, using libx264: ${String(error)}`);
    await runChecked(ctx.run, 'ffmpeg', renderArgs(edl, files, loudness, 'libx264'), options);
  }
  await runChecked(
    ctx.run,
    'ffmpeg',
    thumbnailArgs(files.output, edl.thumbnailS, `shorts/${nn}.jpg`),
    options,
  );
}

type Rendered = { readonly durationS: number } | { readonly error: string };

// The first compile gives the Short's source spans; they are scanned for the streamer's facecam,
// and the Short is compiled again with what the scan found (a VTuber avatar keeps its box).
async function compileWithCams(
  ctx: WorkerContext,
  jobDir: string,
  nn: string,
  input: CompileInput,
): Promise<RenderEdl> {
  const draft = compileIntent(input);
  if (input.frame.streamAvatar) {
    return draft;
  }
  const spans = draft.inputs.map((i) => ({ start: i.srcStart, end: i.srcEnd }));
  const camSamples = await scanCams(ctx, jobDir, nn, spans);
  return compileIntent({ ...input, frame: { ...input.frame, camSamples } });
}

// Compiles and renders one job's Shorts: the render step, and the review step's fixes. A Short
// that compiles to an unusable edit, or whose VTuber avatar is away from its box, is skipped.
export async function shortRenderer(ctx: WorkerContext, jobDir: string, cam: CamBox | null) {
  await installFont(jobDir);
  const input = await loadFrame(jobDir, cam);
  let avatarAway: Awaited<ReturnType<typeof avatarChecker>> | undefined;
  return async (nn: string, intent: EdlIntent): Promise<Rendered> => {
    try {
      const edl = await compileWithCams(ctx, jobDir, nn, { ...input, intent });
      if (cam?.avatar) {
        avatarAway ??= await avatarChecker(ctx, jobDir, cam);
        if (await avatarAway(edl.pieces)) {
          return { error: 'skipped: the avatar is away from its usual place' };
        }
      }
      await renderShort(ctx, jobDir, nn, edl);
      return { durationS: edl.durationS };
    } catch (error) {
      if (!(error instanceof EdlError)) {
        throw error;
      }
      return { error: error.message };
    }
  };
}

export function renderStep(ctx: WorkerContext, cam: CamBox | null, mode: VideoMode = 'full'): Step {
  return {
    name: 'render',
    // 17: the facecam is found per piece (camfind); the saved box is only a hint.
    version: 17,
    params: { font: CAPTION_FONT, cam },
    inputs: [
      'shorts/index.json',
      ...videoInputs(mode),
      ...(mode === 'full' ? [WAV_48K.file] : [AUDIO_SOURCE, 'audio.json']),
      'transcript.json',
      'shots.json',
      'faces.json',
      'speakers.json',
      'probe.json',
    ],
    outputs: [SHORTS_LISTS.rendered],
    run: async (jobDir) => {
      const { shorts } = await readJson(join(jobDir, 'shorts', 'index.json'), ShortsSchema);
      const render = await shortRenderer(ctx, jobDir, cam);
      const rendered: Shorts['shorts'] = [];
      for (const entry of shorts.filter((s) => s.error === null)) {
        const intent = await readJson(join(jobDir, intentFile(entry.nn)), EdlIntentSchema);
        await rm(join(jobDir, fixFile(entry.nn)), { force: true });
        rendered.push({ ...entry, ...(await render(entry.nn, intent)) });
      }
      await writeJson(join(jobDir, SHORTS_LISTS.rendered), { shorts: rendered });
    },
  };
}
