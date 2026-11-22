// The pipeline in run order: media analysis (S1–S4), the moment engine (S5–S7), the finished
// Shorts (S8 design, S9 render), then the checks before posting (S10 review, S11 judge).
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import {
  type CamBox,
  type CompCandidate,
  DEFAULT_SETTINGS,
  LENSES,
  type Settings,
  type StyleProfile,
} from '@snipster/shared';
import { compilationSteps, isCompilation } from './compilation/steps.ts';
import type { Step } from './jobs/manifest.ts';
import type { VideoMode } from './media/video-index.ts';
import type { LiveCut } from './moments/live-cut.ts';
import {
  audioEventsStep,
  diarizeStep,
  facesStep,
  speakersStep,
  transcribeStep,
  transcriptStep,
} from './steps/analysis.ts';
import { audioStep } from './steps/audio.ts';
import { type ChatOfVod, chatStep } from './steps/chat.ts';
import { type ClipsOfVod, clipsStep } from './steps/clips.ts';
import { designStep } from './steps/design.ts';
import { discoverStep, mergeStep } from './steps/discover.ts';
import { fetchStep, isUrl } from './steps/fetch.ts';
import { fetchAudioStep } from './steps/fetch-audio.ts';
import { fetchVideoStep } from './steps/fetch-video.ts';
import { gradeStep } from './steps/grade.ts';
import { judgeStep } from './steps/judge.ts';
import { lookStep } from './steps/look.ts';
import { metadataStep } from './steps/metadata.ts';
import { musicStep } from './steps/music.ts';
import { type Narrator, narrateStep } from './steps/narrate.ts';
import { rankStep } from './steps/rank.ts';
import { reviewStep } from './steps/review.ts';
import { renderStep } from './steps/shorts.ts';
import { shotsStep } from './steps/shots.ts';
import { signalsStep } from './steps/signals.ts';
import type { WorkerContext } from './worker.ts';

// Same source → same job folder, so reruns reuse every cached step.
export function jobIdFor(source: string): string {
  const key =
    isUrl(source) || isCompilation(source) ? source.trim() : resolve(source).toLowerCase();
  return createHash('sha256').update(key).digest('hex').slice(0, 12);
}

type PipelineOptions = {
  // The channel's facecam or VTuber avatar box, when known (see eval/README.md).
  readonly cam?: CamBox | null;
  // The niche style profile the Shorts follow (styles/<niche>.profile.json).
  readonly style?: StyleProfile | null;
  // The app's settings: each Claude step's model, Shorts and posts per video.
  readonly settings?: Settings;
  // Download the whole video first, as before Phase 9 (the eval: its previews cut every moment).
  readonly full?: boolean;
  // Twitch clips of a VOD (the daemon's Helix call); without it a job has no clips.
  readonly clipsOfVod?: ClipsOfVod;
  // A VOD's chat rate (the daemon's readers); without it a job has no chat.
  readonly chatOfVod?: ChatOfVod;
  // The narrator's voice and ComfyUI (16a); without it the Shorts are unnarrated.
  readonly narrator?: Narrator | null;
  // The music library folder (16b); without it the Shorts have no music bed.
  readonly music?: string | null;
  // A compilation's finished Shorts to pick from (16e: its link is `comp:<day>`).
  readonly candidates?: readonly CompCandidate[];
  // The channel's latest narration openers, for the design prompt (16h).
  readonly openers?: readonly string[];
  // The job is a live cut (moments/live-cut.ts): its best moment always becomes a Short.
  readonly live?: LiveCut | null;
};

// A link (Phase 9): the audio first, the Shorts designed from it, then only the video they can use.
// A local file, or `full`: the whole video first.
export async function pipelineSteps(
  source: string,
  ctx: WorkerContext,
  {
    cam = null,
    style = null,
    settings = DEFAULT_SETTINGS,
    full = false,
    clipsOfVod,
    chatOfVod,
    narrator = null,
    music = null,
    candidates = [],
    openers = [],
    live = null,
  }: PipelineOptions = {},
): Promise<Step[]> {
  if (isCompilation(source)) {
    return compilationSteps(ctx, { candidates, llm: settings.models.design, narrator, music });
  }
  const mode: VideoMode = full || !isUrl(source) ? 'full' : 'sections';
  const design = {
    style,
    llm: settings.models.design,
    top: settings.shortsPerVideo,
    openers,
    live,
  };
  return [
    mode === 'full' ? await fetchStep(source, ctx) : fetchAudioStep(source, ctx),
    audioStep(ctx, mode),
    transcribeStep(ctx),
    diarizeStep(ctx),
    transcriptStep(mode),
    audioEventsStep(ctx),
    clipsStep(source, clipsOfVod),
    chatStep(source, chatOfVod, live),
    signalsStep(ctx, mode),
    metadataStep(source, ctx, live?.channel),
    ...LENSES.map((lens) =>
      discoverStep(lens, ctx, style, { llm: settings.models.discover, live }),
    ),
    mergeStep(live),
    // The review model: like the framing director, it looks at frames.
    lookStep(ctx, mode, source, settings.models.review),
    rankStep(ctx, settings.models.rank),
    // The rank model: grading is the same kind of judgment, so it has no setting of its own.
    gradeStep(ctx, settings.models.rank, live),
    designStep(ctx, design),
    narrateStep(ctx, narrator),
    musicStep(ctx, music),
    ...(mode === 'sections' ? [fetchVideoStep(source, ctx)] : []),
    shotsStep(ctx, mode),
    facesStep(ctx, mode),
    speakersStep,
    ...finishSteps(ctx, { cam, settings, mode, isLive: live !== null }),
  ];
}

type Finish = {
  readonly cam: CamBox | null;
  readonly settings: Settings;
  readonly mode: VideoMode;
  readonly isLive: boolean;
};

// S9–S11: the render, then the checks before posting. A live cut's Short is never dropped in review.
function finishSteps(ctx: WorkerContext, { cam, settings, mode, isLive }: Finish): Step[] {
  const review = settings.models.review;
  return [
    renderStep(ctx, cam, mode, review),
    reviewStep(ctx, cam, review, isLive),
    judgeStep(ctx, {
      llm: settings.models.judge,
      maxPosts: settings.postsPerVideo,
      heal: { cam, llm: review },
    }),
  ];
}

// An official Short in the eval set only needs its words (product-plan §13).
export async function clipSteps(url: string, ctx: WorkerContext): Promise<Step[]> {
  return [await fetchStep(url, ctx), audioStep(ctx), transcribeStep(ctx)];
}

// A style reference Short also needs its camera cuts, for its pacing (product-plan §8).
export async function referenceSteps(url: string, ctx: WorkerContext): Promise<Step[]> {
  return [...(await clipSteps(url, ctx)), shotsStep(ctx)];
}
