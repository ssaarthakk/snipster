// The media analysis pipeline (S1–S4), in run order. Later phases append their steps.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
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
import { fetchStep, isUrl } from './steps/fetch.ts';
import { shotsStep } from './steps/shots.ts';
import { signalsStep } from './steps/signals.ts';
import type { WorkerContext } from './worker.ts';

// Same source → same job folder, so reruns reuse every cached step.
export function jobIdFor(source: string): string {
  const key = isUrl(source) ? source.trim() : resolve(source).toLowerCase();
  return createHash('sha256').update(key).digest('hex').slice(0, 12);
}

export async function mediaSteps(source: string, ctx: WorkerContext): Promise<Step[]> {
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
  ];
}
