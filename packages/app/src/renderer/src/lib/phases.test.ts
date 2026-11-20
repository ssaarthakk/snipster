import type { StepState } from '@snipster/shared';
import { STEP_COSTS } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { PHASES, phaseCounts, phaseOf, phaseStates, stepLabel } from './phases.ts';

const at = '2026-10-04T10:00:00Z';
const states = (entries: Record<string, StepState['status']>) =>
  Object.fromEntries(
    Object.entries(entries).map(([step, status]) => [step, { status, updatedAt: at }]),
  );

describe('phaseOf', () => {
  it('puts every pipeline step in exactly one phase', () => {
    for (const { step } of STEP_COSTS) {
      expect(phaseOf(step), step).toBeGreaterThanOrEqual(0);
    }
    expect(phaseOf('fetch')).toBe(0);
    expect(phaseOf('discover-shorts')).toBe(2);
    expect(phaseOf('render')).toBe(3);
    expect(phaseOf('judge')).toBe(4);
  });
});

describe('phaseStates', () => {
  it('shows finished phases done, the current one running and later ones pending', () => {
    const job = states({ 'fetch-audio': 'done', audio: 'done', transcribe: 'running' });
    expect(phaseStates(job, 'running')).toEqual([
      'done',
      'running',
      'pending',
      'pending',
      'pending',
    ]);
  });

  it('marks the phase with a failed step failed', () => {
    const job = states({ 'fetch-audio': 'done', audio: 'done', transcribe: 'failed' });
    expect(phaseStates(job, 'failed')[1]).toBe('failed');
  });

  it('ignores a failure from an earlier attempt once the job runs again', () => {
    // A job retried after Phase 9 runs fetch-audio; its old full-video fetch stays recorded.
    const job = states({ fetch: 'failed', 'fetch-audio': 'running' });
    expect(phaseStates(job, 'running')[0]).toBe('running');
  });

  it('counts a step waiting for the Claude usage limit as running', () => {
    const job = states({ 'fetch-audio': 'done', 'discover-shorts': 'waiting_for_quota' });
    expect(phaseStates(job, 'waiting_for_quota')[2]).toBe('running');
  });

  it('shows every phase done once the job is done', () => {
    expect(phaseStates(states({ judge: 'done' }), 'done')).toEqual(PHASES.map(() => 'done'));
  });
});

describe('phaseCounts', () => {
  it('counts each phase’s finished steps out of all it will run', () => {
    const job = states({ 'fetch-audio': 'done', audio: 'done', transcribe: 'running' });
    const [fetch, understand, find] = phaseCounts(job);
    expect(fetch).toEqual({ done: 2, total: 2 });
    expect(understand).toEqual({ done: 0, total: 8 });
    // Three discovery lenses, then merge, look, rank and grade.
    expect(find).toEqual({ done: 0, total: 7 });
  });

  it('counts a step only some jobs run (a local file’s fetch) once it ran', () => {
    expect(phaseCounts(states({ fetch: 'done' }))[0]).toEqual({ done: 1, total: 3 });
  });
});

describe('stepLabel', () => {
  it('names a step the way the Queue shows it', () => {
    expect(stepLabel('fetch-video')).toBe('Fetch video');
    expect(stepLabel('discover-shorts')).toBe('Discover (shorts)');
    expect(stepLabel('judge')).toBe('Judge');
  });
});
