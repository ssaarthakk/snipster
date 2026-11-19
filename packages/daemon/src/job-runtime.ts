// Runs queued jobs inside the daemon: the runner with the real pipeline, each job's log file, and
// live events for the app (job states, log lines, step progress). `wake` starts the runner when it
// is idle.

import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  inWindow,
  isCompilation,
  isYouTube,
  jobIdFor,
  kickVod,
  kickVodChat,
  kickVodClips,
  type LiveCut,
  liveMomentOf,
  localZone,
  pipelineSteps,
  RateLimitError,
  readSettings,
  runProcess,
  setJobStyleVersion,
  twitchVodChat,
  twitchVodId,
  vodClips,
  type WorkerContext,
  youtubeVodChat,
} from '@snipster/core';
import {
  CANCEL_STEP,
  type Chat,
  type Job,
  NO_CHAT,
  type Settings,
  type Source,
} from '@snipster/shared';
import { type Notify, raise, type WebDeps } from './alerts.ts';
import { dropLiveCuts, freeAllReady } from './cleanup.ts';
import { compilationCandidates, queueCompilation } from './compilations.ts';
import { logSteps, throttle } from './job-log.ts';
import { keepAwake } from './keep-awake.ts';
import { learnCam } from './learn-cam.ts';
import { liveOnly } from './live.ts';
import { cutsRoot } from './live-cut.ts';
import { recentOpeners } from './openers.ts';
import { dataDir, jobDirOf, jobsDir, workerDir, ytDlp } from './paths.ts';
import { createRunner } from './runner.ts';
import { twitchAuth } from './source-videos.ts';
import { styleFor } from './style.ts';
import { claudeLoginMessage, failedJobMessage } from './summary.ts';
import { narratorFor } from './voice.ts';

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

type Run = { readonly settings: Settings; readonly signal: AbortSignal };

// A Kick or Twitch VOD's clips; none for other links, or for Twitch when no Twitch app is saved.
const clipsOfVod = (deps: WebDeps) => async (url: string) => {
  const kick = kickVod(url);
  if (kick) {
    return kickVodClips(deps.http, kick);
  }
  const vodId = twitchVodId(url);
  const auth = vodId ? await twitchAuth(deps) : null;
  return vodId && auth ? vodClips(deps.http, auth, vodId) : [];
};

// A Twitch, Kick or YouTube VOD's chat rate. Chat only adds a signal, so a failed read (Twitch's
// integrity check, say) is logged and the job goes on without it. A cancel or a YouTube 429 still
// stops the job, so the step runs again instead of caching no chat.
const chatOfVod =
  (deps: WebDeps, ctx: WorkerContext, signal: AbortSignal) =>
  async (url: string): Promise<Chat> => {
    try {
      const kick = kickVod(url);
      if (kick) {
        return await kickVodChat(deps.http, kick);
      }
      const twitch = twitchVodId(url);
      if (twitch) {
        return await twitchVodChat(deps.http, twitch);
      }
      return isYouTube(url) ? await youtubeVodChat(ctx, url) : NO_CHAT;
    } catch (error) {
      if (signal.aborted || error instanceof RateLimitError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      ctx.log(`Chat could not be read, so this job has no chat signal: ${message}`);
      return NO_CHAT;
    }
  };

// A live cut's spike (seconds into the cut) and streamer, for its pipeline; null for any other job.
function liveCutOf(db: WebDeps['db'], jobId: string, source: Source): LiveCut | null {
  const moment = liveMomentOf(db, jobId);
  return moment
    ? {
        spikeS: (moment.at - moment.cutStart) / 1000,
        ratio: moment.ratio,
        channel: source.name,
      }
    : null;
}

// The job's pipeline, with each step's start, end and progress reported to the app. Its processes
// stop when the job is cancelled.
async function reportingSteps(job: Job, source: Source, { settings, signal }: Run, deps: WebDeps) {
  const { db, publish } = deps;
  const log = logTo(job, publish);
  let current = '';
  const progress = throttle((fraction: number | null, detail: string) => {
    publish({ type: 'progress', jobId: job.id, step: current, fraction, detail });
  }, PROGRESS_MS);
  // A step's own stop (ComfyUI after narrate) and the job's cancel both end its processes.
  const run: typeof runProcess = (command, args, options) =>
    runProcess(command, args, {
      ...options,
      signal: options?.signal ? AbortSignal.any([options.signal, signal]) : signal,
    });
  const ctx = { run, workerDir, ytDlp, log, progress };
  // The niche's active style version; the job remembers it for the Stats screen.
  const { profile: style, versionId } = await styleFor(db, source.niche);
  setJobStyleVersion(db, job.id, versionId);
  const steps = await pipelineSteps(job.url, ctx, {
    live: liveCutOf(db, job.id, source),
    cam: source.cam,
    style,
    settings,
    clipsOfVod: clipsOfVod(deps),
    chatOfVod: chatOfVod(deps, ctx, signal),
    narrator: narratorFor(settings, dataDir()),
    // Tracks the user drops here beat the worker's loops (16b).
    music: join(dataDir(), 'music'),
    // A compilation (16e) picks from its channel's finished Shorts as they are now.
    candidates: isCompilation(job.url)
      ? await compilationCandidates(db, jobsDir(), source.niche)
      : [],
    openers: await recentOpeners(db, source.niche, jobDirOf),
  });
  return logSteps(steps, {
    log,
    onStart: (step) => {
      current = step;
    },
  });
}

function jobChanged(notify: Notify, job: Job) {
  notify.publish({ type: 'job', job });
  // You cancelled it yourself: nothing to tell you.
  if (job.status === 'failed' && !job.stepStates[CANCEL_STEP]) {
    raise(notify, 'job-failed', failedJobMessage(job));
  }
  learnCam(notify, job).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    raise(notify, 'learn-cam', `Couldn't learn a cam box from a finished job: ${message}`);
  });
  const loggedOut = claudeLoginMessage(job);
  if (loggedOut) {
    raise(notify, 'claude-login', loggedOut);
  }
}

// Hourly: free what is ready, delete the live cuts no longer needed, and queue the day's compilation
// (16e) once there is enough for one.
function startHousekeeping(db: Notify['db'], wake: () => void) {
  const cleanup = { db, jobsDir, jobFolder: jobIdFor };
  const failed = (what: string) => (error: unknown) => {
    process.stderr.write(`${what}: ${error instanceof Error ? error.message : String(error)}\n`);
  };
  const compile = async () => {
    if (await queueCompilation(db, jobsDir())) {
      wake();
    }
  };
  setInterval(() => {
    freeAllReady(cleanup).catch(failed('cleanup'));
    dropLiveCuts(cleanup, cutsRoot(), new Date()).catch(failed('live cuts'));
    compile().catch(failed('compilation'));
  }, CLEANUP_MS).unref();
}

// `ready`: the installed app's first-run setup is done (jobs need the worker it builds).
export function startJobs(notify: WebDeps, ready: () => boolean) {
  const { db } = notify;
  const runner = createRunner({
    db,
    jobDir: (job) => jobDirOf(job.url),
    stepsFor: (job, source, settings, signal) =>
      reportingSteps(job, source, { settings, signal }, notify),
    notify: (job) => jobChanged(notify, job),
    schedule: (fn, ms) =>
      setTimeout(() => {
        fn();
        wake();
      }, ms),
    // Jobs found automatically run only in the nightly window (the steady check starts them).
    allowAuto: () => {
      const { windowStart, windowEnd } = readSettings(db).autonomy;
      // A focus game live: found streams wait, so the PC and the network go to live clips.
      return !liveOnly(db) && inWindow(new Date(), windowStart, windowEnd, localZone());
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
  startHousekeeping(db, wake);
  return { wake, cancel: runner.cancel, startNow: runner.startNow, pause: runner.pause };
}
