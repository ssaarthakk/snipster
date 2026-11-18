// Builders for the runner's tests: a database with one source, steps, and a temp folder per test.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { insertJob, openDb, type Step, saveSource } from '@snipster/core';
import type { Job } from '@snipster/shared';
import { afterEach, beforeEach } from 'vitest';
import type { RunnerDeps } from './runner.ts';

export const step = (name: string, run: () => Promise<void> = async () => {}): Step => ({
  name,
  version: 1,
  inputs: [],
  outputs: [],
  run,
});

// Stands in for a worker process: it runs until its job's signal stops it.
export const untilStopped = (signal: AbortSignal) =>
  new Promise<void>((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('uv was stopped')));
  });

// A database with one allowed source; `steps` is what every job runs.
function setupIn(root: () => string, steps: () => Step[], allowed: boolean) {
  const db = openDb(':memory:');
  const source = saveSource(db, {
    name: 'CaseOh',
    channelUrl: 'https://www.twitch.tv/caseoh_',
    niche: 'streamers',
    allowed,
    post: true,
    cam: null,
  });
  const updates: Job[] = [];
  const scheduled: { ms: number; fn: () => void }[] = [];
  const built: string[] = [];
  const window = { open: true };
  const awake: string[] = [];
  const deps: RunnerDeps = {
    db,
    jobDir: (job) => join(root(), job.id),
    stepsFor: async (job) => {
      built.push(job.id);
      return steps();
    },
    notify: (job) => updates.push(job),
    schedule: (fn, ms) => scheduled.push({ fn, ms }),
    allowAuto: () => window.open,
    allowLive: () => true,
    keepAwake: () => {
      awake.push('on');
      return () => awake.push('off');
    },
  };
  const add = (id: string, origin: 'manual' | 'auto' = 'manual') =>
    insertJob(db, { id, url: `https://v/${id}`, sourceId: source.id, origin });
  return { db, deps, add, updates, scheduled, built, window, awake };
}

// Call once at the top of a test file: each test gets its own job folder, removed after.
export function runnerKit() {
  let root = '';
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'snipster-runner-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });
  return {
    setup: (steps: () => Step[], allowed = true) => setupIn(() => root, steps, allowed),
  };
}
