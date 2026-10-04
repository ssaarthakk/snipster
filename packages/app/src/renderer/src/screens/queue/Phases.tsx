// A job's five phases (Fetch, Understand, Find moments, Edit, Check) with their progress, and all
// its steps as chips.
import type { Job } from '@snipster/shared';
import { Icon, type IconName } from '../../components/icons.tsx';
import { Bar } from '../../components/ui.tsx';
import type { Tone } from '../../lib/alerts.ts';
import {
  PHASES,
  type PhaseState,
  phaseCounts,
  phaseStates,
  phaseSteps,
  stepLabel,
} from '../../lib/phases.ts';

const LOOK: Record<PhaseState, readonly [IconName | null, string, Tone]> = {
  done: ['check', 'text-ok', 'ok'],
  running: ['refresh', 'text-accent-ink', 'accent'],
  failed: ['x', 'text-bad', 'bad'],
  pending: [null, 'text-fg3', 'neutral'],
};

function PhaseCell({
  label,
  state,
  done,
  total,
  waiting,
}: {
  readonly label: string;
  readonly state: PhaseState;
  readonly done: number;
  readonly total: number;
  readonly waiting: boolean;
}) {
  const paused = waiting && state === 'running';
  const [icon, text, tone] = paused ? (['clock', 'text-warn', 'warn'] as const) : LOOK[state];
  const status = {
    done: 'Done',
    running: paused ? 'Waiting' : `${Math.min(done + 1, total)} of ${total}`,
    failed: 'Failed',
    pending: '',
  }[state];
  return (
    <li>
      <div className="mb-1.5 flex items-center justify-between text-[12px]">
        <span className={`font-medium ${state === 'pending' ? 'text-fg3' : 'text-fg'}`}>
          {label}
        </span>
        <span className={`inline-flex items-center gap-1 ${text}`}>
          {icon && <Icon name={icon} className="size-3" />}
          {status}
        </span>
      </div>
      <Bar percent={state === 'done' ? 100 : (done / total) * 100} tone={tone} thin />
    </li>
  );
}

export function PhaseRow({ job }: { readonly job: Job }) {
  const states = phaseStates(job.stepStates, job.status);
  const counts = phaseCounts(job.stepStates);
  return (
    <ol className="mt-4 grid grid-cols-5 gap-2" aria-label="Pipeline phases">
      {PHASES.map((phase, i) => (
        <PhaseCell
          key={phase.label}
          label={phase.label}
          state={states[i] ?? 'pending'}
          done={counts[i]?.done ?? 0}
          total={counts[i]?.total ?? 1}
          waiting={job.status === 'waiting_for_quota'}
        />
      ))}
    </ol>
  );
}

const CHIP: Record<string, string> = {
  done: 'border-line text-fg2',
  running: 'border-accent/40 bg-accent/10 text-accent-ink',
  failed: 'border-bad/40 bg-bad/10 text-bad',
  waiting_for_quota: 'border-warn/40 bg-warn/10 text-warn',
  pending: 'border-dashed border-line text-fg3',
};

export function StepChips({ job }: { readonly job: Job }) {
  return (
    <div className="mt-4 grid grid-cols-5 gap-2">
      {phaseSteps(job.stepStates).map((steps, i) => (
        <div key={PHASES[i]?.label} className="flex flex-col gap-1.5">
          {steps.map((step) => {
            const raw = job.stepStates[step]?.status ?? 'pending';
            // An earlier attempt's failure doesn't count while the job runs again.
            const status = raw === 'failed' && job.status !== 'failed' ? 'pending' : raw;
            return (
              <span
                key={step}
                title={`${stepLabel(step)}: ${status}`}
                className={`inline-flex h-7 items-center gap-1.5 truncate rounded-md border px-2 text-[12px] ${CHIP[status]}`}
              >
                {stepLabel(step)}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
