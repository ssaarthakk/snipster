// S9 render: compile each designed intent into a render EDL and render it with ffmpeg
// (product-plan §6 S9). A Short that fails to compile is skipped; the others still render.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AudioInfoSchema,
  type CamBox,
  type EdlIntent,
  EdlIntentSchema,
  MusicFileSchema,
  type RenderEdl,
  RenderEdlSchema,
  type ShortEntry,
  type Shorts,
  ShortsSchema,
  type StepModel,
} from '@snipster/shared';
import { EdlError } from '../errors.ts';
import { framingFile } from '../framing/director.ts';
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
import { buildAss, CAPTION_FONT, TEXT_FONT } from '../render/captions.ts';
import { type RenderFiles, renderArgs, thumbnailArgs } from '../render/graph.ts';
import { resourcePath } from '../resources.ts';
import type { WorkerContext } from '../worker.ts';
import { intentFile } from './design.ts';
import { compileFramed, loadFrame } from './framed.ts';
import { MUSIC_FILE } from './music.ts';
import { NARRATION_FILE } from './narrate.ts';

const MINUTE = 60_000;
const FONTS = ['Montserrat-ExtraBold.ttf', 'TikTokSans-SemiBold.ttf'];

// ffmpeg runs in the job folder and finds the bundled fonts at fonts/ (captions, contact sheets).
export async function installFont(jobDir: string): Promise<void> {
  await mkdir(join(jobDir, 'fonts'), { recursive: true });
  await Promise.all(
    FONTS.map((f) => copyFile(join(resourcePath('fonts'), f), join(jobDir, 'fonts', f))),
  );
}

export const shortFile = (nn: string) => `shorts/${nn}.mp4`;
export const cleanFile = (nn: string) => `shorts/${nn}.clean.mp4`;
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
// The newest list of the job's Shorts: judged, reviewed or rendered.
export function latestList(jobDir: string): string | null {
  const { judged, reviewed, rendered } = SHORTS_LISTS;
  const latest = [judged, reviewed, rendered].find((file) => existsSync(join(jobDir, file)));
  return latest ? join(jobDir, latest) : null;
}

export async function latestShorts(jobDir: string): Promise<ShortEntry[] | null> {
  const latest = latestList(jobDir);
  return latest ? (await readJson(latest, ShortsSchema)).shorts : null;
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

// A full-mode job has its 48 kHz wav; a link's job reads its audio download (Phase 10), resampled,
// and denoised when the audio step found it noisy.
async function renderAudio(jobDir: string): Promise<AudioSource> {
  if (existsSync(join(jobDir, WAV_48K.file))) {
    return WAV_48K;
  }
  const info = await readJson(join(jobDir, 'audio.json'), AudioInfoSchema);
  return linkAudio(info.denoised ? info.noiseFloorDb : null);
}

// The Short's music bed (16b); none in jobs rendered before the music step.
async function musicOf(jobDir: string, nn: string) {
  const path = join(jobDir, MUSIC_FILE);
  return existsSync(path) ? (await readJson(path, MusicFileSchema)).shorts[nn] : undefined;
}

export async function renderShort(ctx: WorkerContext, jobDir: string, nn: string, edl: RenderEdl) {
  const { sections } = await readVideoIndex(jobDir);
  const audio = await renderAudio(jobDir);
  const music = await musicOf(jobDir, nn);
  const files: RenderFiles = {
    ass: `shorts/${nn}.ass`,
    fontsDir: 'fonts',
    output: shortFile(nn),
    clean: cleanFile(nn),
    videos: edl.inputs.map((input) => locate(sections, input.srcStart, input.srcEnd)),
    audio,
    ...(music ? { music } : {}),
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

// Compiles and renders one job's Shorts: the render step, and the review step's fixes. A Short
// that compiles to an unusable edit, or whose VTuber avatar is away from its box, is skipped.
export async function shortRenderer(
  ctx: WorkerContext,
  jobDir: string,
  cam: CamBox | null,
  director: StepModel | null,
) {
  await installFont(jobDir);
  const input = await loadFrame(jobDir, cam);
  let avatarAway: Awaited<ReturnType<typeof avatarChecker>> | undefined;
  return async (
    nn: string,
    intent: EdlIntent,
    feedback: string | null = null,
  ): Promise<Rendered> => {
    try {
      const edl = await compileFramed(
        ctx,
        jobDir,
        { ...input, intent, nn },
        { director, feedback },
      );
      const dropped = intent.narration.length - edl.narration.length;
      if (dropped > 0) {
        ctx.log(`Short ${nn}: ${dropped} narration lines left out (not spoken, or no room left)`);
      }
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

// `director`: the framing director's model (the review's), or null to never ask it.
export function renderStep(
  ctx: WorkerContext,
  cam: CamBox | null,
  mode: VideoMode = 'full',
  director: StepModel | null = null,
): Step {
  return {
    name: 'render',
    // 17: the facecam is found per piece (camfind); the saved box is only a hint.
    // 18: steady layouts (edl/steady.ts) and the cam panel centered on the face.
    // 19: the cut starts on a game sound just before a range and keeps one in a pause (Phase 13).
    // 20: action Shorts are game-first, with the crop on the director's action (Phase 13).
    // 21: 60 fps output for 60 fps sources (Phase 13).
    // 22: an action Short's game crop pans with the motion (Phase 13).
    // 23: an action Short pushes in on its beats instead of alternating a zoom (Phase 13).
    // 24: an action Short's captions pop, in uppercase (Phase 13).
    // 25: the narrator over the ducked stream (Phase 16).
    // 26: a music bed under the speech (16b).
    // 27: TikTok-style text: the hook box all the way through, plain phrase subtitles.
    // 28: no boxes: a yellow hook with white words, bold subtitles with a hard shadow.
    version: 28,
    params: { font: CAPTION_FONT, textFont: TEXT_FONT, cam, director },
    inputs: [
      'shorts/index.json',
      ...videoInputs(mode),
      ...(mode === 'full' ? [WAV_48K.file] : [AUDIO_SOURCE, 'audio.json']),
      'transcript.json',
      'audio_events.json',
      'signals.json',
      'shots.json',
      'faces.json',
      'speakers.json',
      'probe.json',
      NARRATION_FILE,
      MUSIC_FILE,
    ],
    outputs: [SHORTS_LISTS.rendered],
    run: async (jobDir) => renderDesigned(jobDir, await shortRenderer(ctx, jobDir, cam, director)),
  };
}

// Renders each designed Short. A moment Claude declined or could not design stays listed with its
// reason (the Queue says why a job made no Shorts); every later step skips it.
async function renderDesigned(jobDir: string, render: Awaited<ReturnType<typeof shortRenderer>>) {
  const { shorts } = await readJson(join(jobDir, 'shorts', 'index.json'), ShortsSchema);
  const rendered: Shorts['shorts'] = [];
  for (const entry of shorts) {
    if (entry.error !== null) {
      rendered.push(entry);
      continue;
    }
    const intent = await readJson(join(jobDir, intentFile(entry.nn)), EdlIntentSchema);
    await rm(join(jobDir, fixFile(entry.nn)), { force: true });
    await rm(join(jobDir, framingFile(entry.nn)), { force: true });
    rendered.push({ ...entry, ...(await render(entry.nn, intent)) });
  }
  await writeJson(join(jobDir, SHORTS_LISTS.rendered), { shorts: rendered });
}
