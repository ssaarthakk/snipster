// What the Queue shows for a running job: the running step with its own progress (real, or estimated
// from its usual time), where it is in the pipeline, and the time left for the whole job.
import {
  formatDuration,
  type Job,
  STEP_COSTS,
  type StepProgress,
  stepCostS,
  timeLeftS,
} from '@snipster/shared';

// An estimated bar stops short of full: the step may take longer than usual.
const ESTIMATE_CAP = 0.95;

export type ProgressView = {
  readonly step: string;
  readonly index: number;
  readonly count: number;
  readonly stepFraction: number | null;
  readonly stepDetail: string;
  readonly overall: number | null;
  readonly leftS: number | null;
};

export function progressView(
  job: Job,
  durationS: number | null,
  live: StepProgress | null,
  now: number,
): ProgressView | null {
  const running = Object.entries(job.stepStates).find(([, s]) => s.status === 'running');
  if (!running) {
    return null;
  }
  const [step, state] = running;
  const own = live?.step === step ? live : null;
  const elapsedS = (now - Date.parse(state.updatedAt)) / 1000;
  const costS = durationS === null ? 0 : stepCostS(step, durationS);
  const leftS = timeLeftS({ stepStates: job.stepStates, durationS, live: own, now });
  const totalS = timeLeftS({ stepStates: {}, durationS, live: null, now });
  return {
    step,
    index: STEP_COSTS.findIndex((c) => c.step === step) + 1,
    count: STEP_COSTS.length,
    stepFraction: own?.fraction ?? (costS ? Math.min(elapsedS / costS, ESTIMATE_CAP) : null),
    stepDetail: own?.detail ?? `running for ${formatDuration(elapsedS)}`,
    overall: leftS !== null && totalS ? 1 - leftS / totalS : null,
    leftS,
  };
}
