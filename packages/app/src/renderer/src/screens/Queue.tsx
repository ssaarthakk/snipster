import type { Job, StepProgress } from '@snipster/shared';
import { useEffect, useState } from 'react';
import { Loaded } from '../components/ui.tsx';
import { useLoad } from '../lib/use-load.ts';
import { JobCard } from './JobCard.tsx';

const fetchJobs = () => window.api.jobs();

const replaceJob = (jobs: Job[], job: Job) =>
  jobs.some((j) => j.id === job.id) ? jobs.map((j) => (j.id === job.id ? job : j)) : [job, ...jobs];

export function Queue() {
  const { load, set } = useLoad(fetchJobs);
  // Each running job's latest step progress (log lines are followed by each card).
  const [live, setLive] = useState<Readonly<Record<string, StepProgress>>>({});
  useEffect(
    () =>
      window.api.onEvent((event) => {
        if (event.type === 'job') {
          set((jobs) => replaceJob(jobs, event.job));
        } else if (event.type === 'progress') {
          setLive((current) => ({ ...current, [event.jobId]: event }));
        }
      }),
    [set],
  );
  return (
    <Loaded load={load}>
      {(jobs) =>
        jobs.length ? (
          <ul className="space-y-3">
            {jobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                live={live[job.id] ?? null}
                onChange={(changed) => set((jobs) => replaceJob(jobs, changed))}
              />
            ))}
          </ul>
        ) : (
          <p className="text-neutral-400">No jobs yet. Paste a link on Home.</p>
        )
      }
    </Loaded>
  );
}
