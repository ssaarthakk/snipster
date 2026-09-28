// The pipeline in run order: media analysis (S1–S4), then the moment engine (S5–S7).
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { LENSES } from '@snipster/shared';
import type { Step } from './jobs/manifest.ts';
import {
  audioEventsStep,
  diarizeStep,
  facesStep,
  speakersStep,
  transcribeStep,
  transcriptStep,
} from './steps/analysis.ts';
import { audioStep } from './steps/audio.ts';
import { discoverStep, mergeStep } from './steps/discover.ts';
import { fetchStep, isUrl } from './steps/fetch.ts';
import { metadataStep } from './steps/metadata.ts';
import { rankStep } from './steps/rank.ts';
import { shotsStep } from './steps/shots.ts';
import { signalsStep } from './steps/signals.ts';
import type { WorkerContext } from './worker.ts';

// Same source → same job folder, so reruns reuse every cached step.
export function jobIdFor(source: string): string {
  const key = isUrl(source) ? source.trim() : resolve(source).toLowerCase();
  return createHash('sha256').update(key).digest('hex').slice(0, 12);
}

export async function pipelineSteps(source: string, ctx: WorkerContext): Promise<Step[]> {
  return [
    await fetchStep(source, ctx),
    audioStep(ctx),
    transcribeStep(ctx),
    diarizeStep(ctx),
    transcriptStep,
    shotsStep(ctx),
    facesStep(ctx),
    speakersStep,
    audioEventsStep(ctx),
    signalsStep(ctx),
    metadataStep(source, ctx),
    ...LENSES.map((lens) => discoverStep(lens, ctx)),
    mergeStep,
    rankStep(ctx),
  ];
}

// An official Short in the eval set only needs its words (product-plan §13).
export async function clipSteps(url: string, ctx: WorkerContext): Promise<Step[]> {
  return [await fetchStep(url, ctx), audioStep(ctx), transcribeStep(ctx)];
}
