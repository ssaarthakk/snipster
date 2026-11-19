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
  retryNow,
  runSteps,
  type Step,
  setJobStatus,
  setStepState,
} from '@snipster/core';
import { CANCEL_STEP, type Job, type Settings, type Source, type Status } from '@snipster/shared';

// After a Claude usage limit, a job waits this long before it is tried again (product-plan §11).
const QUOTA_RETRY_MS = 30 * 60_000;
// Why a running job was stopped when it makes way for one you started now, or for a live cut (not a
// cancel).
const STEP_ASIDE = 'step-aside';

export type RunnerDeps = {
  readonly db: DatabaseSync;
  readonly jobDir: (job: Job) => string;
  // The pipeline for a job's source (pipelineSteps in production). Its processes run with `signal`,
  // which a cancel aborts.
  readonly stepsFor: (
    job: Job,
    source: Source,
    settings: Settings,
    signal: AbortSignal,
  ) => Promise<Step[]>;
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

const cancelled = (deps: RunnerDeps, job: Job) =>
  fail(deps, job, CANCEL_STEP, 'You cancelled this job.');

// The pipeline for the job, or null after failing the job (e.g. no style profile for its niche).
async function stepsOf(
  deps: RunnerDeps,
  job: Job,
  source: Source,
  signal: AbortSignal,
): Promise<Step[] | null> {
  try {
    return await deps.stepsFor(job, source, readSettings(deps.db), signal);
  } catch (error) {
    fail(deps, job, 'setup', error instanceof Error ? error.message : String(error));
    return null;
  }
}

async function runQueuedJob(deps: RunnerDeps, job: Job, signal: AbortSignal) {
  const { db } = deps;
  const source = job.sourceId ? getSource(db, job.sourceId) : null;
  // Nothing is processed from a source that is not allowed (CLAUDE.md), checked again here.
  if (!source?.allowed) {
    fail(deps, job, 'source', source ? 'the source is not allowed' : 'the job has no source');
    return;
  }
  setStatus(deps, job.id, 'running');
  const steps = await stepsOf(deps, job, source, signal);
  if (!steps) {
    return;
  }
  let status: Status;
  try {
    await mkdir(deps.jobDir(job), { recursive: true });
    status = await runSteps(
      deps.jobDir(job),
      steps,
      (step, state) => {
        setStepState(db, job.id, step, state);
        deps.notify(getJob(db, job.id));
      },
      signal,
    );
  } catch (error) {
    // Steps report their own failures; this is the runner itself (the job folder, step caches).
    fail(deps, job, 'runner', error instanceof Error ? error.message : String(error));
    return;
  }
  if (signal.aborted) {
    // Making way for Start now: back in the queue; it resumes from its cached steps.
    return signal.reason === STEP_ASIDE ? setStatus(deps, job.id, 'pending') : cancelled(deps, job);
  }
  setStatus(deps, job.id, status);
  if (status === 'waiting_for_quota') {
    // Cancelled while it waited: it stays cancelled.
    const requeue = () =>
      getJob(db, job.id).status === 'waiting_for_quota' && setStatus(deps, job.id, 'pending');
    deps.schedule(requeue, QUOTA_RETRY_MS);
  }
}

// What runs next: nothing while clipping is paused; else Start now's pick, else the oldest job due.
// ponytail: Start now's pick lives in memory; after a restart the job is just one you started.
function createPicker(deps: RunnerDeps) {
  let first: string | null = null;
  return {
    next(): Job | null {
      if (readSettings(deps.db).clippingPaused) {
        return null;
      }
      const picked = first ? getJob(deps.db, first) : null;
      first = null;
      return picked?.status === 'pending'
        ? picked
        : nextPendingJob(deps.db, { allowAuto: deps.allowAuto() });
    },
    pick(id: string) {
      first = id;
    },
  };
}

// The runner itself broke mid-job (the notifier, the database): the row must not stay running, or
// the Queue would show it running until a restart and its channel's live cuts would wait on it.
function failStuck(deps: RunnerDeps, id: string, error: unknown) {
  if (getJob(deps.db, id).status !== 'running') {
    return;
  }
  const reason = error instanceof Error ? error.message : String(error);
  const updatedAt = new Date().toISOString();
  setStepState(deps.db, id, 'runner', { status: 'failed', error: reason, updatedAt });
  setJobStatus(deps.db, id, 'failed');
}

// A queued or waiting job fails as cancelled at once. Failed and done jobs are left alone.
function cancelWaiting(deps: RunnerDeps, id: string) {
  const job = getJob(deps.db, id);
  if (job.status === 'pending' || job.status === 'waiting_for_quota') {
    cancelled(deps, job);
  }
}

type Running = {
  readonly id: string;
  // A live cut, or a job you started now: neither makes way for a live cut.
  readonly held: boolean;
  readonly controller: AbortController;
};

// A live cut goes stale, so a running job of another kind makes way for one (as for Start now) and
// resumes after it.
const liveWaits = (deps: RunnerDeps, running: Running) =>
  !running.held && nextPendingJob(deps.db, { allowAuto: false })?.origin === 'live';

export function createRunner(deps: RunnerDeps) {
  let running: Running | null = null;
  // Start now's pick, until it runs: your own choice is not stopped for a live cut.
  let started: string | null = null;
  const picker = createPicker(deps);
  return {
    // After a restart: jobs left running or waiting for quota go back in the queue.
    recover() {
      requeueStoppedJobs(deps.db);
    },

    // Runs the next pending job to its end; null when the queue is empty or a job is running
    // (which a waiting live cut stops first).
    async runNext(): Promise<Job | null> {
      if (running && liveWaits(deps, running)) {
        running.controller.abort(STEP_ASIDE);
      }
      const job = running ? null : picker.next();
      if (!job) {
        return null;
      }
      const controller = new AbortController();
      running = { id: job.id, held: job.origin === 'live' || job.id === started, controller };
      started = null;
      const sleepAgain = deps.keepAwake();
      try {
        await runQueuedJob(deps, job, controller.signal);
      } catch (error) {
        failStuck(deps, job.id, error);
        throw error;
      } finally {
        sleepAgain();
        running = null;
      }
      return getJob(deps.db, job.id);
    },

    // The Queue's Start now: a queued job runs next, ahead of older ones and outside the nightly
    // window. A running job makes way (only one runs at a time: two Whisper models don't fit the GPU).
    startNow(id: string) {
      if (getJob(deps.db, id).status !== 'pending') {
        return;
      }
      retryNow(deps.db, id);
      picker.pick(id);
      started = id;
      running?.controller.abort(STEP_ASIDE);
    },

    // The Queue's Pause (clippingPaused is saved first): the running job makes way, as for Start
    // now, and nothing starts until clipping is resumed.
    pause() {
      running?.controller.abort(STEP_ASIDE);
    },

    // The Queue's Cancel: the running job's processes are killed (it then fails as cancelled).
    cancel(id: string) {
      if (running?.id === id) {
        running.controller.abort();
        return;
      }
      cancelWaiting(deps, id);
    },
  };
}
