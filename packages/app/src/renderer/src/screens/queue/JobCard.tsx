// One job in the Queue: who and what, its phases, the running step, Start now, Cancel or Retry, its
// log and all its steps.
import {
  CANCEL_STEP,
  formatDuration,
  type Job,
  type JobLog,
  type StepProgress,
} from '@snipster/shared';
import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName, platformIcon } from '../../components/icons.tsx';
import { Avatar } from '../../components/states.tsx';
import { Badge, Bar, Button } from '../../components/ui.tsx';
import type { Tone } from '../../lib/alerts.ts';
import { dayLabel, timeOf } from '../../lib/dates.ts';
import { localTime } from '../../lib/log-line.ts';
import { stepLabel } from '../../lib/phases.ts';
import { progressView } from '../../lib/progress-view.ts';
import { useJobLog } from '../../lib/use-job-log.ts';
import { loaded } from '../../lib/use-load.ts';
import { useNow } from '../../lib/use-now.ts';
import { PhaseRow, StepChips } from './Phases.tsx';

const STATUS: Record<Job['status'], readonly [string, Tone, IconName]> = {
  pending: ['Queued', 'neutral', 'clock'],
  running: ['Running', 'accent', 'refresh'],
  done: ['Done', 'ok', 'okc'],
  failed: ['Failed', 'bad', 'xc'],
  waiting_for_quota: ['Waiting for a limit to reset', 'warn', 'clock'],
};

function JobTitle({
  job,
  name,
  log,
}: {
  readonly job: Job;
  readonly name: string;
  readonly log: JobLog | undefined;
}) {
  const [label, tone, icon] = STATUS[job.status];
  const now = new Date();
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className="truncate font-semibold text-[15px]">
          {name}: {log?.title ?? 'Stream'}
        </h3>
        <Badge tone={tone} icon={icon}>
          {label}
        </Badge>
      </div>
      <div className="mt-0.5 flex items-center gap-3 text-[13px] text-fg3">
        <Icon name={platformIcon(job.url)} className="size-3.5" />
        {log?.durationS != null && <span>{formatDuration(log.durationS)} stream</span>}
        <span>
          Added {dayLabel(job.createdAt, now)} {timeOf(job.createdAt)}
        </span>
      </div>
    </div>
  );
}

function Running({
  job,
  log,
  live,
}: {
  readonly job: Job;
  readonly log: JobLog | undefined;
  readonly live: StepProgress | null;
}) {
  const view = progressView(job, log?.durationS ?? null, live, useNow());
  if (!view) {
    return <PhaseRow job={job} />;
  }
  return (
    <>
      <div className="mt-4">
        <Bar percent={view.overall === null ? null : view.overall * 100} />
      </div>
      <PhaseRow job={job} />
      <div className="mt-4 flex items-center gap-4 rounded-lg border border-line bg-bg/60 px-4 py-3">
        <span className="live-dot size-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="font-medium">{stepLabel(view.step)}</span>
            <span className="tnum truncate text-fg2">{view.stepDetail}</span>
          </div>
          <div className="mt-2">
            <Bar
              percent={view.stepFraction === null ? null : view.stepFraction * 100}
              tone="neutral"
              thin
            />
          </div>
        </div>
      </div>
    </>
  );
}

// The job's log, newest line at the bottom, kept scrolled to the end as lines arrive.
function LogBox({ lines }: { readonly lines: readonly string[] }) {
  const box = useRef<HTMLDivElement>(null);
  const last = lines.at(-1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `last` scrolls to each new line
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [last]);
  return (
    <div
      ref={box}
      role="log"
      className="mt-3 h-44 overflow-y-auto rounded-lg border border-line bg-bg px-4 py-3 font-mono text-[12px] text-fg2 leading-[1.7]"
    >
      {lines.length
        ? lines.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: log lines only ever append
            <div key={i} className="whitespace-pre">
              {localTime(line)}
            </div>
          ))
        : 'Nothing logged yet.'}
    </div>
  );
}

// The waiting step's reason: a Claude usage limit, a Claude login, or YouTube's 429.
const waitingFor = (job: Job) =>
  Object.values(job.stepStates).find((s) => s.status === 'waiting_for_quota')?.error ?? '';

type FailedProps = {
  readonly job: Job;
  readonly onRetry: () => void;
  readonly onDelete: () => void;
};

function Failed({ job, onRetry, onDelete }: FailedProps) {
  const error =
    job.stepStates[CANCEL_STEP]?.error ??
    Object.values(job.stepStates).find((s) => s.error)?.error ??
    'The job failed. Its log says why.';
  return (
    <div className="mt-4 flex items-start gap-3 rounded-lg border border-bad/25 bg-bad/6 px-4 py-3">
      <Icon name="alert" className="mt-0.5 size-4 text-bad" />
      <p className="flex-1 text-[13.5px]">{error}</p>
      <Button variant="primary" small icon="refresh" onClick={onRetry}>
        Retry
      </Button>
      <Button variant="ghost" small icon="xc" onClick={onDelete}>
        Delete
      </Button>
    </div>
  );
}

type Shown = readonly [boolean, (shown: boolean) => void];

function Toggles({ log, steps }: { readonly log: Shown; readonly steps: Shown }) {
  return (
    <div className="mt-4 -mb-1 -ml-2 flex items-center gap-1">
      <Button
        variant="ghost"
        small
        icon="log"
        aria-expanded={log[0]}
        onClick={() => log[1](!log[0])}
      >
        {log[0] ? 'Hide log' : 'Show log'}
      </Button>
      <Button
        variant="ghost"
        small
        icon={steps[0] ? 'down' : 'right'}
        aria-expanded={steps[0]}
        onClick={() => steps[1](!steps[0])}
      >
        All steps
      </Button>
    </div>
  );
}

export function JobCard({
  job,
  name,
  live,
  onRetry,
  onStart,
  onCancel,
  onDelete,
}: {
  readonly job: Job;
  readonly name: string;
  readonly live: StepProgress | null;
  readonly onRetry: () => void;
  readonly onStart: () => void;
  readonly onCancel: () => void;
  readonly onDelete: () => void;
}) {
  const log = loaded(useJobLog(job));
  const [showLog, setShowLog] = useState(job.status === 'running');
  const [showSteps, setShowSteps] = useState(false);
  return (
    <article className="card p-5" aria-label={name}>
      <div className="flex items-start gap-3">
        <Avatar name={name} className="size-9 text-[12px]" />
        <JobTitle job={job} name={name} log={log} />
        {job.status === 'pending' && (
          <Button variant="primary" small icon="play" onClick={onStart}>
            Start now
          </Button>
        )}
        {job.status !== 'done' && job.status !== 'failed' && (
          <Button variant="ghost" small icon="xc" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {job.status === 'running' && <Running job={job} log={log} live={live} />}
      {job.status === 'pending' && (
        <p className="mt-3 text-[13.5px] text-fg2">
          Starts when the running job finishes, or in the nightly window if it was found
          automatically. Start now pauses the running job; it resumes after.
        </p>
      )}
      {job.status === 'waiting_for_quota' && (
        <>
          <PhaseRow job={job} />
          <p className="mt-4 flex items-center gap-2 text-[13.5px] text-fg2">
            <Icon name="clock" className="size-4 text-warn" />
            {waitingFor(job)} Resumes by itself; nothing to do.
          </p>
        </>
      )}
      {job.status === 'failed' && (
        <>
          <PhaseRow job={job} />
          <Failed job={job} onRetry={onRetry} onDelete={onDelete} />
        </>
      )}
      {showSteps && <StepChips job={job} />}
      {showLog && <LogBox lines={log?.lines ?? []} />}
      {job.status !== 'pending' && (
        <Toggles log={[showLog, setShowLog]} steps={[showSteps, setShowSteps]} />
      )}
    </article>
  );
}
