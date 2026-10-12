import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  getJob,
  insertJob,
  openDb,
  QuotaError,
  type Step,
  saveSource,
  setJobStatus,
} from '@snipster/core';
import type { Job } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRunner, type RunnerDeps } from './runner.ts';

let root = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'snipster-runner-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const step = (name: string, run: () => Promise<void> = async () => {}): Step => ({
  name,
  version: 1,
  inputs: [],
  outputs: [],
  run,
});

// A database with one allowed source; `steps` is what every job runs.
function setup(steps: () => Step[], allowed = true) {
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
    jobDir: (job) => join(root, job.id),
    stepsFor: async (job) => {
      built.push(job.id);
      return steps();
    },
    notify: (job) => updates.push(job),
    schedule: (fn, ms) => scheduled.push({ fn, ms }),
    allowAuto: () => window.open,
    keepAwake: () => {
      awake.push('on');
      return () => awake.push('off');
    },
  };
  const add = (id: string, origin: 'manual' | 'auto' = 'manual') =>
    insertJob(db, { id, url: `https://v/${id}`, sourceId: source.id, origin });
  return { db, deps, add, updates, scheduled, built, window, awake };
}

describe('the job runner', () => {
  it('leaves a job found automatically until the nightly window opens', async () => {
    const { deps, add, window } = setup(() => [step('fetch')]);
    add('auto', 'auto');
    window.open = false;
    expect(await createRunner(deps).runNext()).toBeNull();
    window.open = true;
    expect((await createRunner(deps).runNext())?.status).toBe('done');
  });

  it('keeps the PC awake while a job runs, and lets it sleep after', async () => {
    const { deps, add, awake } = setup(() => [step('fetch')]);
    add('j1');
    await createRunner(deps).runNext();
    expect(awake).toEqual(['on', 'off']);
  });

  it('runs the oldest pending job, recording each step and the final status', async () => {
    const { db, deps, add, updates } = setup(() => [step('fetch'), step('transcribe')]);
    add('j1');
    add('j2');
    await createRunner(deps).runNext();
    expect(getJob(db, 'j1')).toMatchObject({
      status: 'done',
      stepStates: { fetch: { status: 'done' }, transcribe: { status: 'done' } },
    });
    expect(getJob(db, 'j2').status).toBe('pending');
    expect(updates.at(0)?.status).toBe('running');
    expect(updates.at(-1)?.status).toBe('done');
  });

  it('runs one job at a time', async () => {
    let release = () => {};
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { db, deps, add } = setup(() => [step('fetch', () => blocked)]);
    add('j1');
    add('j2');
    const runner = createRunner(deps);
    const first = runner.runNext();
    expect(await runner.runNext()).toBeNull();
    release();
    await first;
    expect([getJob(db, 'j1').status, getJob(db, 'j2').status]).toEqual(['done', 'pending']);
  });

  it('puts a job a stopped daemon left running back in the queue', async () => {
    const { db, deps, add } = setup(() => [step('fetch')]);
    add('j1');
    setJobStatus(db, 'j1', 'running');
    const runner = createRunner(deps);
    runner.recover();
    expect(getJob(db, 'j1').status).toBe('pending');
    await runner.runNext();
    expect(getJob(db, 'j1').status).toBe('done');
  });

  it('waits after a usage limit and tries the job again 30 minutes later', async () => {
    const limited = step('discover', async () => {
      throw new QuotaError('usage limit reached');
    });
    const { db, deps, add, scheduled } = setup(() => [limited]);
    add('j1');
    await createRunner(deps).runNext();
    expect(getJob(db, 'j1').status).toBe('waiting_for_quota');
    expect(scheduled.map((s) => s.ms)).toEqual([30 * 60_000]);
    scheduled[0]?.fn();
    expect(getJob(db, 'j1').status).toBe('pending');
  });

  it('refuses a job whose source is no longer allowed, without running anything', async () => {
    const { db, deps, add, built } = setup(() => [step('fetch')], false);
    add('j1');
    await createRunner(deps).runNext();
    expect(getJob(db, 'j1')).toMatchObject({
      status: 'failed',
      stepStates: { source: { status: 'failed', error: 'the source is not allowed' } },
    });
    expect(built).toEqual([]);
  });

  it('fails a job whose pipeline cannot be built, and keeps the runner going', async () => {
    const { db, deps, add } = setup(() => [step('fetch')]);
    add('j1');
    add('j2');
    let calls = 0;
    const runner = createRunner({
      ...deps,
      stepsFor: async () => {
        calls += 1;
        if (calls === 1) {
          throw new Error('no style profile for niche streamers');
        }
        return [step('fetch')];
      },
    });
    await runner.runNext();
    expect(getJob(db, 'j1')).toMatchObject({
      status: 'failed',
      stepStates: { setup: { status: 'failed', error: 'no style profile for niche streamers' } },
    });
    await runner.runNext();
    expect(getJob(db, 'j2').status).toBe('done');
  });

  it('fails a job when the runner itself breaks, instead of leaving it running', async () => {
    const { db, deps, add } = setup(() => [step('fetch')]);
    add('j1');
    add('j2');
    // The job folder can't be created: a file is in the way.
    await writeFile(join(root, 'j1'), 'not a folder');
    const runner = createRunner(deps);
    await runner.runNext();
    expect(getJob(db, 'j1')).toMatchObject({
      status: 'failed',
      stepStates: { runner: { status: 'failed' } },
    });
    await runner.runNext();
    expect(getJob(db, 'j2').status).toBe('done');
  });

  it('has nothing to do when the queue is empty', async () => {
    const { deps } = setup(() => [step('fetch')]);
    expect(await createRunner(deps).runNext()).toBeNull();
  });
});
