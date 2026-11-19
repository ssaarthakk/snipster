import { getJob, QuotaError, readSettings, retryNow, writeSettings } from '@snipster/core';
import { describe, expect, it, vi } from 'vitest';
import { createRunner } from './runner.ts';
import { runnerKit, step, untilStopped } from './runner-test-kit.ts';

const { setup } = runnerKit();

describe('the job controls', () => {
  it('stops a running job when it is cancelled, and a restart does not bring it back', async () => {
    const { db, deps, add, updates } = setup(() => []);
    add('j1');
    add('j2');
    const runner = createRunner({
      ...deps,
      stepsFor: async (_job, _source, _settings, signal) => [
        step('transcribe', () => untilStopped(signal)),
        step('rank'),
      ],
    });
    const running = runner.runNext();
    await vi.waitFor(() => expect(getJob(db, 'j1').stepStates.transcribe?.status).toBe('running'));
    runner.cancel('j1');
    await running;
    expect(getJob(db, 'j1')).toMatchObject({
      status: 'failed',
      stepStates: { cancel: { error: 'You cancelled this job.' } },
    });
    expect(getJob(db, 'j1').stepStates.rank).toBeUndefined();
    expect(updates.filter((j) => j.status === 'failed').every((j) => j.stepStates.cancel)).toBe(
      true,
    );
    runner.recover();
    expect(getJob(db, 'j1').status).toBe('failed');
    expect(getJob(db, 'j2').status).toBe('pending');
  });

  it('cancels a queued job without running it, and Retry queues it again', async () => {
    const { db, deps, add, built } = setup(() => [step('fetch')]);
    add('j1');
    const runner = createRunner(deps);
    runner.cancel('j1');
    expect(getJob(db, 'j1').status).toBe('failed');
    expect(await runner.runNext()).toBeNull();
    expect(built).toEqual([]);
    retryNow(db, 'j1');
    expect(getJob(db, 'j1').stepStates.cancel).toBeUndefined();
    expect((await runner.runNext())?.status).toBe('done');
  });

  it('keeps a job cancelled while it waited for the usage limit out of the queue', async () => {
    const limited = step('discover', async () => {
      throw new QuotaError('usage limit reached');
    });
    const { db, deps, add, scheduled } = setup(() => [limited]);
    add('j1');
    const runner = createRunner(deps);
    await runner.runNext();
    runner.cancel('j1');
    scheduled[0]?.fn();
    expect(getJob(db, 'j1').status).toBe('failed');
  });

  it('starts a found job now, outside the nightly window and ahead of older jobs', async () => {
    const { deps, add, window } = setup(() => [step('fetch')]);
    add('older');
    add('found', 'auto');
    window.open = false;
    const runner = createRunner(deps);
    runner.startNow('found');
    expect((await runner.runNext())?.id).toBe('found');
    expect((await runner.runNext())?.id).toBe('older');
  });

  it('pauses a running job for one started now, and resumes it after', async () => {
    let calls = 0;
    // The first run of j1 waits until stopped; its rerun finishes.
    const transcribe = (signal: AbortSignal) =>
      step('transcribe', () => {
        calls += 1;
        return calls > 1 ? Promise.resolve() : untilStopped(signal);
      });
    const { db, deps, add } = setup(() => []);
    add('j1');
    add('j2');
    const runner = createRunner({
      ...deps,
      stepsFor: async (_job, _source, _settings, signal) => [transcribe(signal)],
    });
    const running = runner.runNext();
    await vi.waitFor(() => expect(getJob(db, 'j1').stepStates.transcribe?.status).toBe('running'));
    runner.startNow('j2');
    await running;
    expect(getJob(db, 'j1').status).toBe('pending');
    expect((await runner.runNext())?.id).toBe('j2');
    expect(await runner.runNext()).toMatchObject({ id: 'j1', status: 'done' });
  });

  it('does pause a running job for a live cut, and resume it after', async () => {
    let calls = 0;
    const { db, deps, add } = setup(() => []);
    add('vod');
    const runner = createRunner({
      ...deps,
      stepsFor: async (_job, _source, _settings, signal) => [
        step('transcribe', () => {
          calls += 1;
          return calls > 1 ? Promise.resolve() : untilStopped(signal);
        }),
      ],
    });
    const running = runner.runNext();
    await vi.waitFor(() => expect(getJob(db, 'vod').stepStates.transcribe?.status).toBe('running'));
    add('cut', 'live');
    // The wake after a cut is queued: nothing new starts, but the running job steps aside.
    expect(await runner.runNext()).toBeNull();
    await running;
    expect(getJob(db, 'vod').status).toBe('pending');
    expect((await runner.runNext())?.id).toBe('cut');
    expect(await runner.runNext()).toMatchObject({ id: 'vod', status: 'done' });
  });

  it('does not pause a running live cut for the next one', async () => {
    const { db, deps, add } = setup(() => []);
    add('first', 'live');
    const runner = createRunner({
      ...deps,
      stepsFor: async (_job, _source, _settings, signal) => [
        step('transcribe', () => untilStopped(signal)),
      ],
    });
    const running = runner.runNext();
    await vi.waitFor(() => expect(getJob(db, 'first').status).toBe('running'));
    add('second', 'live');
    expect(await runner.runNext()).toBeNull();
    expect(getJob(db, 'first').status).toBe('running');
    runner.cancel('first');
    await running;
  });

  it('does not pause a job you started now for a live cut', async () => {
    const { db, deps, add } = setup(() => []);
    add('mine');
    const runner = createRunner({
      ...deps,
      stepsFor: async (_job, _source, _settings, signal) => [
        step('transcribe', () => untilStopped(signal)),
      ],
    });
    runner.startNow('mine');
    const running = runner.runNext();
    await vi.waitFor(() => expect(getJob(db, 'mine').status).toBe('running'));
    add('cut', 'live');
    expect(await runner.runNext()).toBeNull();
    expect(getJob(db, 'mine').status).toBe('running');
    runner.cancel('mine');
    await running;
  });

  it('does not leave a job running when the runner itself breaks', async () => {
    const { db, deps, add } = setup(() => [step('fetch')]);
    add('j1');
    const notify = () => {
      throw new Error('the event stream is closed');
    };
    await expect(createRunner({ ...deps, notify }).runNext()).rejects.toThrow('event stream');
    expect(getJob(db, 'j1')).toMatchObject({
      status: 'failed',
      stepStates: { runner: { error: 'the event stream is closed' } },
    });
  });

  it('puts the running job back in the queue when clipping is paused, and resumes it after', async () => {
    let calls = 0;
    const { db, deps, add } = setup(() => []);
    add('j1');
    const runner = createRunner({
      ...deps,
      stepsFor: async (_job, _source, _settings, signal) => [
        step('transcribe', () => {
          calls += 1;
          return calls > 1 ? Promise.resolve() : untilStopped(signal);
        }),
      ],
    });
    const running = runner.runNext();
    await vi.waitFor(() => expect(getJob(db, 'j1').stepStates.transcribe?.status).toBe('running'));
    writeSettings(db, { ...readSettings(db), clippingPaused: true });
    runner.pause();
    await running;
    expect(getJob(db, 'j1').status).toBe('pending');
    expect(await runner.runNext()).toBeNull();
    writeSettings(db, { ...readSettings(db), clippingPaused: false });
    expect(await runner.runNext()).toMatchObject({ id: 'j1', status: 'done' });
  });
});
