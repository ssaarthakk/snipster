// Runs queued jobs inside the daemon: the runner with the real pipeline, each job's log file, and
// live events for the app (job states, log lines, step progress). `wake` starts the runner when it
// is idle.
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  inWindow,
  jobIdFor,
  localZone,
  pipelineSteps,
  readSettings,
  runProcess,
  setJobStyleVersion,
} from '@snipster/core';
import type { Job, Settings, Source } from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';
import { freeAllReady } from './cleanup.ts';
import { logSteps, throttle } from './job-log.ts';
import { keepAwake } from './keep-awake.ts';
import { dataDir, jobDirOf, workerDir, ytDlp } from './paths.ts';
import { createRunner } from './runner.ts';
import { styleFor } from './style.ts';
import { claudeLoginMessage, failedJobMessage } from './summary.ts';

// A steady check so a job requeued after a usage limit starts even if nothing else wakes it.
const IDLE_CHECK_MS = 60_000;
// Finished jobs whose Shorts sat undecided for 7 days free their source files.
const CLEANUP_MS = 60 * 60_000;
// Progress updates per job: one a second is live enough and keeps the event stream small.
const PROGRESS_MS = 1000;

// Each line goes to the job's log file and to the app.
function logTo(job: Job, publish: Notify['publish']) {
  const dir = join(jobDirOf(job.url), 'logs');
  mkdirSync(dir, { recursive: true });
  return (message: string) => {
    const line = `${new Date().toISOString()} ${message}`;
    appendFileSync(join(dir, 'job.log'), `${line}\n`);
    publish({ type: 'log', jobId: job.id, line });
  };
}

// The job's pipeline, with each step's start, end and progress reported to the app.
async function reportingSteps(job: Job, source: Source, settings: Settings, notify: Notify) {
  const { db, publish } = notify;
  const log = logTo(job, publish);
  let current = '';
  const progress = throttle((fraction: number | null, detail: string) => {
    publish({ type: 'progress', jobId: job.id, step: current, fraction, detail });
  }, PROGRESS_MS);
  const ctx = { run: runProcess, workerDir, ytDlp, log, progress };
  // The niche's active style version; the job remembers it for the Stats screen.
  const { profile: style, versionId } = await styleFor(db, source.niche);
  setJobStyleVersion(db, job.id, versionId);
  const steps = await pipelineSteps(job.url, ctx, { cam: source.cam, style, settings });
  return logSteps(steps, {
    log,
    onStart: (step) => {
      current = step;
    },
  });
}

// `ready`: the installed app's first-run setup is done (jobs need the worker it builds).
export function startJobs(notify: Notify, ready: () => boolean): () => void {
  const { db, publish } = notify;
  const runner = createRunner({
    db,
    jobDir: (job) => jobDirOf(job.url),
    stepsFor: (job, source, settings) => reportingSteps(job, source, settings, notify),
    notify: (job) => {
      publish({ type: 'job', job });
      if (job.status === 'failed') {
        raise(notify, 'job-failed', failedJobMessage(job));
      }
      const loggedOut = claudeLoginMessage(job);
      if (loggedOut) {
        raise(notify, 'claude-login', loggedOut);
      }
    },
    schedule: (fn, ms) =>
      setTimeout(() => {
        fn();
        wake();
      }, ms),
    // Jobs found automatically run only in the nightly window (the steady check starts them).
    allowAuto: () => {
      const { windowStart, windowEnd } = readSettings(db).autonomy;
      return inWindow(new Date(), windowStart, windowEnd, localZone());
    },
    keepAwake,
  });
  // Runs queued jobs one after another until the queue is empty. While a job runs, runNext()
  // answers null, so a second wake ends at once and the first one carries on.
  const wake = () => {
    if (!ready()) {
      return;
    }
    void (async () => {
      try {
        let ran = await runner.runNext();
        while (ran) {
          ran = await runner.runNext();
        }
      } catch (error) {
        process.stderr.write(`runner: ${error instanceof Error ? error.stack : String(error)}\n`);
      }
    })();
  };
  runner.recover();
  wake();
  setInterval(wake, IDLE_CHECK_MS).unref();
  const cleanup = { db, jobsDir: () => join(dataDir(), 'jobs'), jobFolder: jobIdFor };
  setInterval(() => {
    freeAllReady(cleanup).catch((error: unknown) => {
      process.stderr.write(`cleanup: ${error instanceof Error ? error.message : String(error)}\n`);
    });
  }, CLEANUP_MS).unref();
  return wake;
}
