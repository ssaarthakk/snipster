import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StepState } from '@snipster/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthError, QuotaError, RateLimitError } from '../errors.ts';
import type { Step } from './manifest.ts';
import { runSteps } from './run-steps.ts';

const dirs: string[] = [];
function jobDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'snipster-job-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'source.txt'), 'source');
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A step that copies its input to its output and counts how often it really ran.
function copyStep(overrides: Partial<Step> = {}) {
  const counter = { runs: 0 };
  const step: Step = {
    name: 'copy',
    version: 1,
    inputs: ['source.txt'],
    outputs: ['copy.txt'],
    run: async (dir) => {
      counter.runs += 1;
      await writeFile(join(dir, 'copy.txt'), readFileSync(join(dir, 'source.txt')));
    },
    ...overrides,
  };
  return { step, counter };
}

function recorder() {
  const states: Array<[string, StepState['status']]> = [];
  return { states, report: (step: string, state: StepState) => states.push([step, state.status]) };
}

describe('runSteps', () => {
  it('runs a step once, then skips it while inputs, params and version are unchanged', async () => {
    const dir = jobDir();
    const { step, counter } = copyStep();
    expect(await runSteps(dir, [step], recorder().report)).toBe('done');
    expect(await runSteps(dir, [step], recorder().report)).toBe('done');
    expect(counter.runs).toBe(1);
  });

  it('reruns a step when its params or version change', async () => {
    const dir = jobDir();
    const { step, counter } = copyStep({ params: { prompt: 'v1' } });
    await runSteps(dir, [step], recorder().report);
    await runSteps(dir, [{ ...step, params: { prompt: 'v2' } }], recorder().report);
    await runSteps(dir, [{ ...step, params: { prompt: 'v2' }, version: 2 }], recorder().report);
    expect(counter.runs).toBe(3);
  });

  it('reruns a step when an input file changes or an output is missing', async () => {
    const dir = jobDir();
    const { step, counter } = copyStep();
    await runSteps(dir, [step], recorder().report);
    writeFileSync(join(dir, 'source.txt'), 'changed source');
    utimesSync(join(dir, 'source.txt'), new Date(), new Date(Date.now() + 5000));
    await runSteps(dir, [step], recorder().report);
    rmSync(join(dir, 'copy.txt'));
    await runSteps(dir, [step], recorder().report);
    expect(counter.runs).toBe(3);
  });

  it('pauses on QuotaError without running later steps', async () => {
    const dir = jobDir();
    const claude = copyStep({
      name: 'discover',
      run: () => Promise.reject(new QuotaError('limit')),
    });
    const later = copyStep({ name: 'rank' });
    const { states, report } = recorder();
    expect(await runSteps(dir, [claude.step, later.step], report)).toBe('waiting_for_quota');
    expect(states).toEqual([
      ['discover', 'running'],
      ['discover', 'waiting_for_quota'],
    ]);
    expect(later.counter.runs).toBe(0);
  });

  it('also waits when Claude Code is logged out, instead of failing the job', async () => {
    const dir = jobDir();
    const claude = copyStep({ name: 'rank', run: () => Promise.reject(new AuthError('expired')) });
    expect(await runSteps(dir, [claude.step], recorder().report)).toBe('waiting_for_quota');
  });

  it('also waits when YouTube rate-limits the downloads, instead of failing the job', async () => {
    const dir = jobDir();
    const fetch = copyStep({ name: 'fetch', run: () => Promise.reject(new RateLimitError('429')) });
    expect(await runSteps(dir, [fetch.step], recorder().report)).toBe('waiting_for_quota');
  });

  it('marks a failing step with its error and stops the job', async () => {
    const dir = jobDir();
    const broken = copyStep({ name: 'fetch', run: () => Promise.reject(new Error('404')) });
    const states: StepState[] = [];
    expect(await runSteps(dir, [broken.step], (_name, state) => states.push(state))).toBe('failed');
    expect(states.at(-1)).toMatchObject({ status: 'failed', error: 'fetch: 404' });
  });

  it('resumes after the last completed step when rerun', async () => {
    const dir = jobDir();
    const first = copyStep({ name: 'first' });
    let failNext = true;
    const flaky = copyStep({
      name: 'second',
      outputs: ['second.txt'],
      run: async (d) => {
        if (failNext) {
          failNext = false;
          throw new Error('crash');
        }
        await writeFile(join(d, 'second.txt'), 'ok');
      },
    });
    expect(await runSteps(dir, [first.step, flaky.step], recorder().report)).toBe('failed');
    expect(await runSteps(dir, [first.step, flaky.step], recorder().report)).toBe('done');
    expect(first.counter.runs).toBe(1);
  });
});
