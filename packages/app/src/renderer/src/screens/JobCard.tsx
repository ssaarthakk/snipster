import {
  type Job,
  type JobLog,
  STEP_COSTS,
  type StepProgress,
  type StepState,
} from '@snipster/shared';
import { useEffect, useRef, useState } from 'react';
import { Button, ErrorText } from '../components/ui.tsx';
import { localTime } from '../lib/log-line.ts';
import { useJobLog } from '../lib/use-job-log.ts';
import { errorText, type Load } from '../lib/use-load.ts';
import { JobProgress } from './JobProgress.tsx';

const STATUS: Record<Job['status'], readonly [label: string, className: string]> = {
  pending: ['queued', 'bg-neutral-700 text-neutral-200'],
  running: ['running', 'bg-sky-800 text-sky-100'],
  done: ['done', 'bg-emerald-800 text-emerald-100'],
  failed: ['failed', 'bg-red-800 text-red-100'],
  waiting_for_quota: ['waiting for Claude usage limit', 'bg-amber-800 text-amber-100'],
};

const MARK: Record<StepState['status'], string> = {
  pending: '·',
  running: '▶',
  done: '✓',
  failed: '✕',
  waiting_for_quota: '⏸',
};

// Every pipeline step (those not reached yet as pending), then any setup step that failed.
function StepTicks({ states }: { readonly states: Job['stepStates'] }) {
  const names = [...new Set([...STEP_COSTS.map((c) => c.step), ...Object.keys(states)])];
  return (
    <div className="flex flex-wrap gap-1.5">
      {names.map((name) => {
        const status = states[name]?.status ?? 'pending';
        return (
          <span
            key={name}
            className={`rounded px-1.5 py-0.5 text-xs ${status === 'running' ? 'bg-sky-900 text-sky-100' : 'bg-neutral-900 text-neutral-400'}`}
          >
            {MARK[status]} {name}
          </span>
        );
      })}
    </div>
  );
}

// The job's log, newest line at the bottom, kept scrolled to the end as lines arrive.
function LogPanel({ load }: { readonly load: Load<JobLog> }) {
  const box = useRef<HTMLPreElement>(null);
  const lines = load.kind === 'ready' ? load.data.lines : [];
  const last = lines.at(-1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `last` scrolls to each new line
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [last]);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-neutral-400">Log ({lines.length} lines)</summary>
      <ErrorText message={load.kind === 'error' ? load.message : null} />
      <pre
        ref={box}
        className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded bg-neutral-900 p-3 font-mono text-neutral-300 text-xs"
      >
        {lines.length ? lines.map(localTime).join('\n') : 'Nothing logged yet.'}
      </pre>
    </details>
  );
}

// Retry a failed job (it resumes at the step that failed). Free a finished job's big source files:
// they are deleted automatically once you decided its Shorts (or after 7 days); this frees them now.
function Actions({ job, onChange }: { readonly job: Job; readonly onChange: (job: Job) => void }) {
  const [error, setError] = useState<string | null>(null);
  const act = async (action: () => Promise<Job>) => {
    try {
      onChange(await action());
    } catch (e) {
      setError(errorText(e));
    }
  };
  const free = async () => {
    await window.api.freeJob(job.id);
    return { ...job, freedAt: new Date().toISOString() };
  };
  const finished = job.status === 'done' || job.status === 'failed';
  return (
    <div className="flex items-center gap-3">
      {job.status === 'failed' && (
        <Button tone="primary" onClick={() => void act(() => window.api.retryJob(job.id))}>
          Retry
        </Button>
      )}
      {finished && !job.freedAt && (
        <Button onClick={() => void act(free)}>Free space (delete the source video)</Button>
      )}
      {job.freedAt && (
        <p className="text-neutral-500 text-xs">Source files deleted (the Shorts are kept).</p>
      )}
      <ErrorText message={error} />
    </div>
  );
}

export function JobCard({
  job,
  live,
  onChange,
}: {
  readonly job: Job;
  readonly live: StepProgress | null;
  readonly onChange: (job: Job) => void;
}) {
  const log = useJobLog(job);
  const failed = Object.values(job.stepStates).find((s) => s.error);
  const [label, className] = STATUS[job.status];
  return (
    <li className="space-y-3 rounded-lg border border-neutral-800 p-4">
      <div className="flex items-center gap-3">
        <span className={`rounded px-2 py-0.5 text-xs ${className}`}>{label}</span>
        <span className="truncate text-sm">{job.url}</span>
        <span className="ml-auto text-neutral-500 text-xs">
          {new Date(job.createdAt).toLocaleString()}
        </span>
      </div>
      {job.status === 'running' && (
        <JobProgress
          job={job}
          durationS={log.kind === 'ready' ? log.data.durationS : null}
          live={live}
        />
      )}
      <StepTicks states={job.stepStates} />
      {failed && <p className="text-red-300 text-sm">{failed.error}</p>}
      <LogPanel load={log} />
      <Actions job={job} onChange={onChange} />
    </li>
  );
}
