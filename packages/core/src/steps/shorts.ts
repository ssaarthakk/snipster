// S9 render: compile each designed intent into a render EDL and render it with ffmpeg
// (product-plan §6 S9). A Short that fails to compile is skipped; the others still render.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type CamBox,
  EdlIntentSchema,
  FacesSchema,
  type RenderEdl,
  RenderEdlSchema,
  type Shorts,
  ShortsSchema,
  ShotsSchema,
  SourceInfoSchema,
  SpeakerMapSchema,
  TranscriptSchema,
} from '@snipster/shared';
import { type CompileInput, compileIntent } from '../edl/compile.ts';
import { detectStreamCam } from '../edl/stream-cam.ts';
import { EdlError } from '../errors.ts';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runChecked } from '../proc.ts';
import { loudnessArgs, parseLoudness } from '../render/audio.ts';
import { avatarChecker } from '../render/avatar-check.ts';
import { buildAss, CAPTION_FONT } from '../render/captions.ts';
import { type RenderFiles, renderArgs, thumbnailArgs } from '../render/graph.ts';
import type { WorkerContext } from '../worker.ts';
import { intentFile } from './design.ts';

const MINUTE = 60_000;
// Snipster runs from the repo, so the bundled font is found relative to this file.
const FONT_FILE = fileURLToPath(
  new URL('../../../../assets/fonts/Montserrat-ExtraBold.ttf', import.meta.url),
);

export const shortFile = (nn: string) => `shorts/${nn}.mp4`;
const edlFile = (nn: string) => `shorts/${nn}.edl.json`;
const RENDERED = 'shorts/rendered.json';

// The rendered Shorts in rank order (null before this step ran), each with the source spans it
// cuts: ratings are keyed by them.
export async function renderedShorts(jobDir: string) {
  if (!existsSync(join(jobDir, RENDERED))) {
    return null;
  }
  const { shorts } = await readJson(join(jobDir, RENDERED), ShortsSchema);
  return Promise.all(
    shorts
      .filter((s) => s.error === null)
      .map(async (s) => {
        const edl = await readJson(join(jobDir, edlFile(s.nn)), RenderEdlSchema);
        return { ...s, spans: edl.inputs.map((i) => ({ start: i.srcStart, end: i.srcEnd })) };
      }),
  );
}

async function loadFrame(
  jobDir: string,
  cam: CamBox | null,
): Promise<Omit<CompileInput, 'intent'>> {
  const [probe, faces, speakers, shots, transcript] = await Promise.all([
    readJson(join(jobDir, 'probe.json'), SourceInfoSchema),
    readJson(join(jobDir, 'faces.json'), FacesSchema),
    readJson(join(jobDir, 'speakers.json'), SpeakerMapSchema),
    readJson(join(jobDir, 'shots.json'), ShotsSchema),
    readJson(join(jobDir, 'transcript.json'), TranscriptSchema),
  ]);
  const [W, H] = [probe.width, probe.height];
  // A configured channel cam wins; detection only finds clear, real faces.
  const streamCam = cam
    ? { x: cam.x * W, y: cam.y * H, w: cam.w * W, h: cam.h * H }
    : detectStreamCam(faces, shots, W, H);
  const streamAvatar = cam?.avatar === true;
  const frame = { width: W, height: H, faces, speakers, streamCam, streamAvatar };
  return { frame, words: transcript.words, shots };
}

export async function renderShort(ctx: WorkerContext, jobDir: string, nn: string, edl: RenderEdl) {
  const files: RenderFiles = { ass: `shorts/${nn}.ass`, fontsDir: 'fonts', output: shortFile(nn) };
  const options = { cwd: jobDir, timeoutMs: 20 * MINUTE };
  await writeJson(join(jobDir, edlFile(nn)), edl);
  await writeFile(join(jobDir, files.ass), buildAss(edl));
  const loudness = parseLoudness(
    (await runChecked(ctx.run, 'ffmpeg', loudnessArgs(edl), options)).stderr,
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

export function renderStep(ctx: WorkerContext, cam: CamBox | null): Step {
  return {
    name: 'render',
    // 16: a VTuber Short is skipped when the avatar is away from its usual box.
    version: 16,
    params: { font: CAPTION_FONT, cam },
    inputs: [
      'shorts/index.json',
      'source.mp4',
      'audio_48k.wav',
      'transcript.json',
      'shots.json',
      'faces.json',
      'speakers.json',
      'probe.json',
    ],
    outputs: [RENDERED],
    run: async (jobDir) => {
      await mkdir(join(jobDir, 'fonts'), { recursive: true });
      await copyFile(FONT_FILE, join(jobDir, 'fonts', 'Montserrat-ExtraBold.ttf'));
      const { shorts } = await readJson(join(jobDir, 'shorts', 'index.json'), ShortsSchema);
      const loaded = await loadFrame(jobDir, cam);
      const { durationS } = await readJson(join(jobDir, 'probe.json'), SourceInfoSchema);
      const avatarAway = cam?.avatar ? await avatarChecker(ctx, jobDir, cam, durationS) : null;
      const rendered: Shorts['shorts'] = [];
      for (const entry of shorts.filter((s) => s.error === null)) {
        const intent = await readJson(join(jobDir, intentFile(entry.nn)), EdlIntentSchema);
        try {
          const edl = compileIntent({ ...loaded, intent });
          if (await avatarAway?.(edl.pieces)) {
            rendered.push({ ...entry, error: 'skipped: the avatar is away from its usual place' });
            continue;
          }
          await renderShort(ctx, jobDir, entry.nn, edl);
          rendered.push({ ...entry, durationS: edl.durationS });
        } catch (error) {
          if (!(error instanceof EdlError)) {
            throw error;
          }
          rendered.push({ ...entry, error: error.message });
        }
      }
      await writeJson(join(jobDir, RENDERED), { shorts: rendered });
    },
  };
}
