import { describe, expect, it } from 'vitest';
import { formatDuration, STEP_COSTS, stepCostS, timeLeftS } from './estimate.ts';
import type { StepState } from './job.ts';

const NOW = Date.parse('2026-10-02T03:00:00.000Z');
const HOUR = 3600;
const done: StepState = { status: 'done', updatedAt: '2026-10-02T02:00:00.000Z' };
const runningSince = (minutesAgo: number): StepState => ({
  status: 'running',
  updatedAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
});
const total = (durationS: number) =>
  STEP_COSTS.reduce((s, c) => s + stepCostS(c.step, durationS), 0);

describe('timeLeftS', () => {
  it('is unknown until the source duration is known', () => {
    expect(timeLeftS({ stepStates: {}, durationS: null, live: null, now: NOW })).toBeNull();
  });

  it('counts every step that is not done', () => {
    const left = timeLeftS({ stepStates: {}, durationS: 3 * HOUR, live: null, now: NOW });
    expect(left).toBe(total(3 * HOUR));
    const afterFetch = timeLeftS({
      stepStates: { fetch: done, audio: done },
      durationS: 3 * HOUR,
      live: null,
      now: NOW,
    });
    expect(afterFetch).toBe(total(3 * HOUR) - stepCostS('audio', 3 * HOUR));
  });

  it('uses the running step’s real progress when it reports one', () => {
    const cost = stepCostS('transcribe', 3 * HOUR);
    const left = timeLeftS({
      stepStates: { fetch: done, audio: done, transcribe: runningSince(1) },
      durationS: 3 * HOUR,
      live: { step: 'transcribe', fraction: 0.75, detail: '' },
      now: NOW,
    });
    expect(left).toBeCloseTo(total(3 * HOUR) - stepCostS('audio', 3 * HOUR) - cost * 0.75);
  });

  it('otherwise counts the running step’s elapsed time against its usual cost', () => {
    const states = { fetch: done, audio: done, transcribe: done, diarize: runningSince(10) };
    const left = timeLeftS({ stepStates: states, durationS: 3 * HOUR, live: null, now: NOW });
    const before = ['audio', 'transcribe'].reduce((s, n) => s + stepCostS(n, 3 * HOUR), 0);
    expect(left).toBe(total(3 * HOUR) - before - 600);
  });

  it('never counts a slow running step below zero', () => {
    const states = { fetch: done, audio: runningSince(600) };
    const left = timeLeftS({ stepStates: states, durationS: HOUR, live: null, now: NOW });
    expect(left).toBe(total(HOUR) - stepCostS('audio', HOUR));
  });
});

describe('stepCostS', () => {
  it('grows with the source length for audio steps and is fixed for Claude and video steps', () => {
    expect(stepCostS('transcribe', 2 * HOUR)).toBe(2 * stepCostS('transcribe', HOUR));
    // Faces run on the downloaded sections only (Phase 9), whatever the stream's length.
    expect(stepCostS('faces', 2 * HOUR)).toBe(stepCostS('faces', HOUR));
    expect(stepCostS('rank', 2 * HOUR)).toBe(stepCostS('rank', HOUR));
    expect(stepCostS('setup', HOUR)).toBe(0);
  });
});

describe('formatDuration', () => {
  it('says hours and minutes in words', () => {
    expect(formatDuration(20)).toBe('under a minute');
    expect(formatDuration(5 * 60 + 20)).toBe('5 min');
    expect(formatDuration(2 * HOUR)).toBe('2 h');
    expect(formatDuration(HOUR + 25 * 60)).toBe('1 h 25 min');
  });
});
