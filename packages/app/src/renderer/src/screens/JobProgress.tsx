import { formatDuration, type Job, type StepProgress } from '@snipster/shared';
import { useEffect, useState } from 'react';
import { progressView } from '../lib/progress-view.ts';

// Re-renders every few seconds, for the running step's elapsed time.
const TICK_MS = 5000;

function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

// A bar for a fraction; an unknown fraction pulses instead.
function Bar({ fraction, tone }: { readonly fraction: number | null; readonly tone: string }) {
  return (
    <div className="h-2 overflow-hidden rounded bg-neutral-800">
      <div
        className={`h-full ${tone} ${fraction === null ? 'w-full animate-pulse opacity-40' : ''}`}
        style={fraction === null ? undefined : { width: `${Math.round(fraction * 100)}%` }}
      />
    </div>
  );
}

const percent = (fraction: number | null) =>
  fraction === null ? '' : ` · ${Math.round(fraction * 100)}%`;

// The whole job's progress and time left, then the running step's own progress.
export function JobProgress({
  job,
  durationS,
  live,
}: {
  readonly job: Job;
  readonly durationS: number | null;
  readonly live: StepProgress | null;
}) {
  const now = useNow();
  const view = progressView(job, durationS, live, now);
  if (!view) {
    return null;
  }
  const left =
    view.leftS === null
      ? 'time left is known once the audio is downloaded'
      : `about ${formatDuration(view.leftS)} left`;
  return (
    <div className="space-y-2 text-sm">
      <div className="flex justify-between text-neutral-300">
        <span>
          Step {view.index} of {view.count}
          {percent(view.overall)}
        </span>
        <span>{left}</span>
      </div>
      <Bar fraction={view.overall} tone="bg-sky-600" />
      <div className="flex justify-between text-neutral-400 text-xs">
        <span>{view.step}</span>
        <span>
          {view.stepDetail}
          {percent(view.stepFraction)}
        </span>
      </div>
      <Bar fraction={view.stepFraction} tone="bg-emerald-600" />
    </div>
  );
}
