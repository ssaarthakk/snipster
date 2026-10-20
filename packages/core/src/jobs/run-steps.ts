import type { Status, StepState } from '@snipster/shared';
import { AuthError, QuotaError, RateLimitError } from '../errors.ts';
import { fingerprint, isFresh, type Step, writeManifest } from './manifest.ts';

type ReportStep = (step: string, state: StepState) => void;

const state = (status: Status, error?: string): StepState => ({
  status,
  ...(error ? { error } : {}),
  updatedAt: new Date().toISOString(),
});

// Runs steps in order. Cached steps are skipped, so a restarted job resumes after the last
// completed step. Returns the job's resulting status; later steps do not run after a stop, or once
// `signal` says the job was cancelled.
export async function runSteps(
  jobDir: string,
  steps: readonly Step[],
  report: ReportStep,
  signal?: AbortSignal,
): Promise<Status> {
  for (const step of steps) {
    if (signal?.aborted) {
      return 'failed';
    }
    const current = await fingerprint(jobDir, step);
    if (await isFresh(jobDir, step, current)) {
      report(step.name, state('done'));
      continue;
    }
    report(step.name, state('running'));
    try {
      await step.run(jobDir);
      await writeManifest(jobDir, step, current);
      report(step.name, state('done'));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Claude (usage limit, logged out) or YouTube (429) can't be used right now: wait, then go
      // on from here.
      if (
        error instanceof QuotaError ||
        error instanceof AuthError ||
        error instanceof RateLimitError
      ) {
        report(step.name, state('waiting_for_quota', message));
        return 'waiting_for_quota';
      }
      report(step.name, state('failed', `${step.name}: ${message}`));
      return 'failed';
    }
  }
  return 'done';
}
