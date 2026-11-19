// Frees a finished job's source video and audio (15–20 GB for a long stream) once they are no longer
// needed: when every one of its Shorts is decided (by you, or cleared by the gate, which posts it on
// its own), or 7 days after it finished. Undecided Shorts keep the source until then, so a held
// Short can still be fixed and re-rendered.
import { readdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  freeSourceFiles,
  getJob,
  latestShorts,
  listDecisions,
  listJobs,
  setJobFreed,
} from '@snipster/core';
import { autoPosts, gateOf, type Job } from '@snipster/shared';

const KEEP_UNDECIDED_MS = 7 * 24 * 60 * 60_000;

export type CleanupDeps = {
  readonly db: DatabaseSync;
  readonly jobsDir: () => string;
  readonly jobFolder: (url: string) => string;
};

// When the job finished: its last step's update (never before it was created).
const finishedAt = (job: Job) =>
  Math.max(
    Date.parse(job.createdAt),
    ...Object.values(job.stepStates).map((s) => Date.parse(s.updatedAt)),
  );

export function readyToFree(
  job: Job,
  shorts: readonly string[],
  decided: ReadonlySet<string>,
  now: Date,
): boolean {
  if (job.status !== 'done' || job.freedAt) {
    return false;
  }
  const allDecided = shorts.every((nn) => decided.has(nn));
  return allDecided || now.getTime() - finishedAt(job) >= KEEP_UNDECIDED_MS;
}

const ACTIVE = new Set<Job['status']>(['pending', 'running', 'waiting_for_quota']);

// Jobs of the same link share one folder: freeing it under one still to run breaks that one
// (2026-10-20: rejecting a VOD's last streamers Short freed it mid-download for its vtubers job).
export const folderInUse = (job: Job, jobs: readonly Job[], folder: (url: string) => string) =>
  jobs.some(
    (other) =>
      other.id !== job.id && ACTIVE.has(other.status) && folder(other.url) === folder(job.url),
  );

// The job's folder under the jobs directory.
export const jobDirIn = (deps: Omit<CleanupDeps, 'db'>, job: Job) =>
  join(deps.jobsDir(), deps.jobFolder(job.url));

// Deletes the job's source files now; returns the bytes freed.
export async function freeJob(deps: CleanupDeps, job: Job): Promise<number> {
  const freed = await freeSourceFiles(jobDirIn(deps, job));
  setJobFreed(deps.db, job.id);
  return freed;
}

export async function freeIfReady(deps: CleanupDeps, jobId: string): Promise<void> {
  const job = getJob(deps.db, jobId);
  if (folderInUse(job, listJobs(deps.db), deps.jobFolder)) {
    return;
  }
  const shorts = ((await latestShorts(jobDirIn(deps, job))) ?? []).filter((s) => s.error === null);
  const decisions = listDecisions(deps.db);
  const decided = new Set(
    shorts
      .filter((s) => decisions.has(`${jobId}/${s.nn}`) || autoPosts(gateOf(s.judge)))
      .map((s) => s.nn),
  );
  if (
    readyToFree(
      job,
      shorts.map((s) => s.nn),
      decided,
      new Date(),
    )
  ) {
    await freeJob(deps, job);
  }
}

const KEEP_CUT_MS = 7 * 24 * 60 * 60_000;

// Cut folders (named by their moment's epoch ms) old enough to delete whatever became of their job.
export const staleCuts = (folders: readonly string[], nowMs: number) =>
  folders.filter((name) => nowMs - Number(name) >= KEEP_CUT_MS);

// Live cuts (about 100 MB each) are deleted once they are no longer needed: when their job made a
// Short (the job's folder holds its own copy of the video), or after 7 days. A cut whose job failed
// or made no Short stays until then, so Retry can still run it.
export async function dropLiveCuts(deps: CleanupDeps, cutsDir: string, now: Date): Promise<void> {
  const done = listJobs(deps.db).filter((j) => j.origin === 'live' && j.status === 'done');
  const used: string[] = [];
  for (const job of done.filter((j) => resolve(dirname(dirname(j.url))) === resolve(cutsDir))) {
    const shorts = (await latestShorts(jobDirIn(deps, job))) ?? [];
    if (shorts.some((s) => s.error === null)) {
      used.push(dirname(job.url));
    }
  }
  // A cut whose job still has to run (clipping paused for a week, say) is kept however old.
  const needed = new Set(
    listJobs(deps.db)
      .filter((j) => ACTIVE.has(j.status))
      .map((j) => resolve(dirname(j.url))),
  );
  const names = await readdir(cutsDir).catch(() => []);
  const stale = staleCuts(names, now.getTime()).map((name) => join(cutsDir, name));
  for (const folder of new Set([...used, ...stale.filter((f) => !needed.has(resolve(f)))])) {
    await rm(folder, { recursive: true, force: true });
  }
}

// Every finished job that is ready (run now and then by the daemon, for the 7-day rule).
export async function freeAllReady(deps: CleanupDeps): Promise<void> {
  for (const job of listJobs(deps.db).filter((j) => j.status === 'done' && !j.freedAt)) {
    await freeIfReady(deps, job.id);
  }
}
