import { type Job, STEP_COSTS, type StepState, stepCostS } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { progressView } from './progress-view.ts';

const NOW = Date.parse('2026-10-02T03:00:00.000Z');
const HOUR = 3600;
const done: StepState = { status: 'done', updatedAt: '2026-10-02T02:00:00.000Z' };
const runningSince = (minutesAgo: number): StepState => ({
  status: 'running',
  updatedAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
});
const job = (stepStates: Job['stepStates']): Job => ({
  id: 'j1',
  url: 'https://www.twitch.tv/videos/1',
  sourceId: 's1',
  status: 'running',
  freedAt: null,
  createdAt: '2026-10-02T01:00:00.000Z',
  stepStates,
});

describe('progressView', () => {
  it('is null when no step is running', () => {
    expect(progressView(job({ fetch: done }), HOUR, null, NOW)).toBeNull();
  });

  it('shows the running step’s own progress and where it is in the pipeline', () => {
    const live = { step: 'fetch-audio', fraction: 0.4, detail: '0.2 of 0.6 GB' };
    const view = progressView(job({ 'fetch-audio': runningSince(5) }), null, live, NOW);
    expect(view).toMatchObject({
      step: 'fetch-audio',
      index: 1,
      count: STEP_COSTS.length,
      stepFraction: 0.4,
      stepDetail: '0.2 of 0.6 GB',
      leftS: null,
    });
  });

  it('estimates a step without progress from its usual time', () => {
    const states = { fetch: done, audio: done, transcribe: done, diarize: runningSince(10) };
    const view = progressView(job(states), 3 * HOUR, null, NOW);
    expect(view?.stepFraction).toBeCloseTo(600 / stepCostS('diarize', 3 * HOUR));
    expect(view?.stepDetail).toBe('running for 10 min');
    expect(view?.overall).toBeGreaterThan(0);
  });

  it('ignores progress left over from the previous step', () => {
    const live = { step: 'fetch', fraction: 1, detail: '10.0 of 10.0 GB' };
    const view = progressView(job({ fetch: done, audio: runningSince(1) }), HOUR, live, NOW);
    expect(view?.stepDetail).toBe('running for 1 min');
  });
});
