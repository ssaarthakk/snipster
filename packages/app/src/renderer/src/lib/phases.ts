// The pipeline's ~20 steps in the five phases the Queue shows (the redesign mockup).
import { type Job, STEP_COSTS, type StepState } from '@snipster/shared';
import { capital } from './text.ts';

export const PHASES = [
  { label: 'Fetch', steps: ['fetch', 'fetch-audio', 'audio'] },
  {
    label: 'Understand',
    // metadata (the stream's title and description) runs after the transcript since Phase 9.
    steps: [
      'transcribe',
      'diarize',
      'transcript',
      'audio-events',
      'clips',
      'chat',
      'signals',
      'metadata',
    ],
  },
  { label: 'Find moments', steps: ['discover', 'merge', 'look', 'rank', 'grade'] },
  {
    label: 'Edit',
    steps: ['design', 'narrate', 'music', 'fetch-video', 'shots', 'faces', 'speakers', 'render'],
  },
  { label: 'Check', steps: ['review', 'judge'] },
] as const;

export type PhaseState = 'pending' | 'running' | 'done' | 'failed';

// "discover-shorts" is one of the discover step's lenses.
const base = (step: string) => (step.startsWith('discover-') ? 'discover' : step);

export const phaseOf = (step: string): number =>
  PHASES.findIndex((phase) => (phase.steps as readonly string[]).includes(base(step)));

function stateOf(
  own: readonly StepState['status'][],
  laterStarted: boolean,
  jobDone: boolean,
): PhaseState {
  if (own.includes('failed')) {
    return 'failed';
  }
  if (jobDone || (laterStarted && own.every((s) => s === 'done'))) {
    return 'done';
  }
  return own.length ? 'running' : 'pending';
}

// Each phase's state, from the steps that have run so far.
export function phaseStates(
  stepStates: Readonly<Record<string, StepState>>,
  status: Job['status'],
): PhaseState[] {
  const byPhase = PHASES.map(() => [] as StepState['status'][]);
  for (const [step, state] of Object.entries(stepStates)) {
    // While the job runs again, a failed step is an earlier attempt's (a retried job keeps it).
    if (state.status !== 'failed' || status === 'failed') {
      byPhase[phaseOf(step)]?.push(state.status);
    }
  }
  return byPhase.map((own, i) =>
    stateOf(
      own,
      byPhase.slice(i + 1).some((later) => later.length > 0),
      status === 'done',
    ),
  );
}

// Each phase's steps: those every link job runs, plus any others this job ran (a local file's fetch).
export function phaseSteps(stepStates: Readonly<Record<string, StepState>>): string[][] {
  const names = [...new Set([...STEP_COSTS.map((c) => c.step), ...Object.keys(stepStates)])];
  return PHASES.map((_, i) => names.filter((step) => phaseOf(step) === i));
}

export const phaseCounts = (stepStates: Readonly<Record<string, StepState>>) =>
  phaseSteps(stepStates).map((steps) => ({
    done: steps.filter((step) => stepStates[step]?.status === 'done').length,
    total: steps.length,
  }));

// "fetch-video" → "Fetch video", "discover-shorts" → "Discover (shorts)".
export function stepLabel(step: string): string {
  const [head = '', ...rest] = step.split('-');
  const name = capital(head);
  if (head === 'discover' && rest.length) {
    return `${name} (${rest.join(' ')})`;
  }
  return [name, ...rest].join(' ');
}
