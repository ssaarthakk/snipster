// One Short's render EDL with all its framing: the facecam scan, the framing director, and an
// action Short's pan and punch-ins. Used by the render step and the review step's fixes.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  AudioEventsSchema,
  type CamBox,
  FacesSchema,
  FramingFileSchema,
  type FramingScene,
  NarrationFileSchema,
  type RenderEdl,
  ShotsSchema,
  SignalsSchema,
  SourceInfoSchema,
  SpeakerMapSchema,
  type StepModel,
  TranscriptSchema,
} from '@snipster/shared';
import { isAction } from '../edl/action.ts';
import { type LoudSentence, punchIns } from '../edl/beats.ts';
import { type CompileInput, compileIntent } from '../edl/compile.ts';
import { directFraming, framingFile } from '../framing/director.ts';
import { readJson } from '../json-file.ts';
import type { WorkerContext } from '../worker.ts';
import { scanCams } from './camfind.ts';
import { followAction } from './motion.ts';
import { NARRATION_FILE } from './narrate.ts';

// A job rendered before Phase 16 has no narration.
async function spokenNarration(jobDir: string) {
  const path = join(jobDir, NARRATION_FILE);
  return existsSync(path) ? (await readJson(path, NarrationFileSchema)).lines : [];
}

export async function loadFrame(jobDir: string, cam: CamBox | null) {
  const [probe, faces, speakers, shots, transcript, { events }, signals, narration] =
    await Promise.all([
      readJson(join(jobDir, 'probe.json'), SourceInfoSchema),
      readJson(join(jobDir, 'faces.json'), FacesSchema),
      readJson(join(jobDir, 'speakers.json'), SpeakerMapSchema),
      readJson(join(jobDir, 'shots.json'), ShotsSchema),
      readJson(join(jobDir, 'transcript.json'), TranscriptSchema),
      readJson(join(jobDir, 'audio_events.json'), AudioEventsSchema),
      readJson(join(jobDir, 'signals.json'), SignalsSchema),
      spokenNarration(jobDir),
    ]);
  const [W, H] = [probe.width, probe.height];
  const streamCam = cam ? { x: cam.x * W, y: cam.y * H, w: cam.w * W, h: cam.h * H } : null;
  const streamAvatar = cam?.avatar === true;
  // Each Short's facecam scan is added once its source spans are known (shortRenderer).
  const frame = { ...probe, faces, speakers, streamCam, streamAvatar, camSamples: [] };
  const input: Omit<CompileInput, 'intent'> = {
    frame,
    words: transcript.words,
    events,
    shots,
    narration,
    sourceS: probe.durationS,
  };
  // An action Short's beats when it has no game sound (edl/beats.ts).
  const loud = transcript.sentences.map((s, i) => ({
    ...s,
    lufs: signals.sentences[i]?.loudnessLufs ?? null,
  }));
  return { ...input, loud };
}

// With no cam box drawn and the scan finding no cam for this much of the Short, it would mostly be
// the blurred full frame: the framing director is asked first.
const MOSTLY_FALLBACK = 0.5;
const fallbackShare = (edl: RenderEdl) =>
  edl.pieces
    .filter((p) => p.layout === 'fallback')
    .reduce((sum, p) => sum + p.srcEnd - p.srcStart, 0) / Math.max(edl.durationS, 1);

// The director's model (null: never ask it) and what a check found wrong with the framing.
type Ask = { readonly director: StepModel | null; readonly feedback: string | null };
type Directed = { readonly scenes: FramingScene[]; readonly actionOnly: boolean };

// Feedback always asks the director again; otherwise an earlier answer is reused (a word fix keeps
// mostly the same scenes), or it is asked when the Short would be mostly the blurred full frame,
// or where the action is in an action Short. Its cam answer is used only when asked about the cam.
async function directedScenes(
  ctx: WorkerContext,
  jobDir: string,
  input: CompileInput & { readonly nn: string; readonly edl: RenderEdl },
  ask: Ask,
): Promise<Directed | null> {
  const { director, feedback } = ask;
  const noCam = !input.frame.streamCam && fallbackShare(input.edl) >= MOSTLY_FALLBACK;
  const saved = join(jobDir, framingFile(input.nn));
  if (feedback === null && existsSync(saved)) {
    const file = await readJson(saved, FramingFileSchema);
    return { scenes: file.scenes, actionOnly: file.feedback === null && !noCam };
  }
  if (!director || (feedback === null && !noCam && !input.frame.gameFirst)) {
    return null;
  }
  const actionOnly = feedback === null && !noCam;
  const scenes = await directFraming(ctx, jobDir, {
    ...input,
    feedback,
    actionOnly,
    llm: director,
  });
  return { scenes, actionOnly };
}

// The first compile gives the Short's source spans; they are scanned for the streamer's facecam
// (a VTuber avatar keeps its box), and the Short is compiled again with what the scan found and,
// when asked, the framing director's scenes. An action Short is game-first only with a director to
// follow the action: the taller game panel shows less of the game's width. Its game crop then pans
// with the motion inside it (steps/motion.ts) and pushes in on its beats (edl/beats.ts).
export async function compileFramed(
  ctx: WorkerContext,
  jobDir: string,
  input: CompileInput & { readonly nn: string; readonly loud: readonly LoudSentence[] },
  ask: Ask,
): Promise<RenderEdl> {
  const draft = compileIntent(input);
  const spans = draft.inputs.map((i) => ({ start: i.srcStart, end: i.srcEnd }));
  const gameFirst = ask.director !== null && isAction(draft.pieces, input.words, input.events);
  const camSamples = input.frame.streamAvatar ? [] : await scanCams(ctx, jobDir, input.nn, spans);
  const scanned = { ...input, frame: { ...input.frame, camSamples, gameFirst } };
  const edl = compileIntent(scanned);
  const directed = await directedScenes(ctx, jobDir, { ...scanned, edl }, ask);
  const framed = directed
    ? compileIntent({ ...scanned, frame: { ...scanned.frame, ...directed } })
    : edl;
  const sources = { events: input.events, loud: input.loud };
  return gameFirst
    ? punchIns(await followAction(ctx, jobDir, { ...input, edl: framed }), sources)
    : framed;
}
