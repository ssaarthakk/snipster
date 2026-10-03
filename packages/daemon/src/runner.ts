// The daemon's job runner: one job at a time, oldest first (product-plan §10). A job runs the
// pipeline for its source; finished steps are cached, so a requeued job resumes where it stopped.
import { mkdir } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import {
  getJob,
  getSource,
  nextPendingJob,
  readSettings,
  requeueStoppedJobs,
  runSteps,
  type Step,
  setJobStatus,
  setStepState,
} from '@snipster/core';
import type { Job, Settings, Source, Status } from '@snipster/shared';

// After a Claude usage limit, a job waits this long before it is tried again (product-plan §11).
const QUOTA_RETRY_MS = 30 * 60_000;

export type RunnerDeps = {
  readonly db: DatabaseSync;
  readonly jobDir: (job: Job) => string;
  // The pipeline for a job's source (pipelineSteps in production).
  readonly stepsFor: (job: Job, source: Source, settings: Settings) => Promise<Step[]>;
  // Every change to a job (the app's live queue).
  readonly notify: (job: Job) => void;
  readonly schedule: (fn: () => void, ms: number) => void;
  // Whether jobs found automatically may run now (the nightly window, Phase 7).
  readonly allowAuto: () => boolean;
  // Keeps Windows from sleeping while a job runs; returns the function that lets it sleep again.
  readonly keepAwake: () => () => void;
};

function setStatus(deps: RunnerDeps, id: string, status: Status) {
  setJobStatus(deps.db, id, status);
  deps.notify(getJob(deps.db, id));
}

// A job that fails before its pipeline runs: the reason is shown as a pseudo-step.
function fail(deps: RunnerDeps, job: Job, step: string, reason: string) {
  const updatedAt = new Date().toISOString();
  setStepState(deps.db, job.id, step, { status: 'failed', error: reason, updatedAt });
  setStatus(deps, job.id, 'failed');
}

// The pipeline for the job, or null after failing the job (e.g. no style profile for its niche).
async function stepsOf(deps: RunnerDeps, job: Job, source: Source): Promise<Step[] | null> {
  try {
    return await deps.stepsFor(job, source, readSettings(deps.db));
  } catch (error) {
    fail(deps, job, 'setup', error instanceof Error ? error.message : String(error));
    return null;
  }
}

async function runQueuedJob(deps: RunnerDeps, job: Job) {
  const { db } = deps;
  const source = job.sourceId ? getSource(db, job.sourceId) : null;
  // Nothing is processed from a source that is not allowed (CLAUDE.md), checked again here.
  if (!source?.allowed) {
    fail(deps, job, 'source', source ? 'the source is not allowed' : 'the job has no source');
    return;
  }
  setStatus(deps, job.id, 'running');
  const steps = await stepsOf(deps, job, source);
  if (!steps) {
    return;
  }
  let status: Status;
  try {
    await mkdir(deps.jobDir(job), { recursive: true });
    status = await runSteps(deps.jobDir(job), steps, (step, state) => {
      setStepState(db, job.id, step, state);
      deps.notify(getJob(db, job.id));
    });
  } catch (error) {
    // Steps report their own failures; this is the runner itself (the job folder, step caches).
    fail(deps, job, 'runner', error instanceof Error ? error.message : String(error));
    return;
  }
  setStatus(deps, job.id, status);
  if (status === 'waiting_for_quota') {
    deps.schedule(() => setStatus(deps, job.id, 'pending'), QUOTA_RETRY_MS);
  }
}

export function createRunner(deps: RunnerDeps) {
  let busy = false;
  return {
    // After a restart: jobs left running or waiting for quota go back in the queue.
    recover() {
      requeueStoppedJobs(deps.db);
    },

    // Runs the next pending job to its end; null when the queue is empty or a job is running.
    async runNext(): Promise<Job | null> {
      const job = busy ? null : nextPendingJob(deps.db, { allowAuto: deps.allowAuto() });
      if (!job) {
        return null;
      }
      busy = true;
      const sleepAgain = deps.keepAwake();
      try {
        await runQueuedJob(deps, job);
      } finally {
        sleepAgain();
        busy = false;
      }
      return getJob(deps.db, job.id);
    },
  };
}
