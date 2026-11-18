// The Queue: running, waiting and queued jobs with their progress, then the finished ones, where a
// job's source video can be deleted to free space.
import type { Job, StepProgress } from '@snipster/shared';
import { Fragment, useEffect, useState } from 'react';
import { Icon } from '../../components/icons.tsx';
import { Confirm } from '../../components/overlay.tsx';
import { Page } from '../../components/page.tsx';
import { Avatar, EmptyState } from '../../components/states.tsx';
import { useRun } from '../../components/toast.tsx';
import { Badge, Button, Loaded, SectionTitle } from '../../components/ui.tsx';
import { dayLabel, timeOf } from '../../lib/dates.ts';
import { finishedAt } from '../../lib/home.ts';
import { formatBytes } from '../../lib/text.ts';
import { useJobLog } from '../../lib/use-job-log.ts';
import { fetches, useLiveLoad } from '../../lib/use-live.ts';
import { loaded, updateSettings, useLoad } from '../../lib/use-load.ts';
import { DriveLinks } from './DriveLinks.tsx';
import { JobCard } from './JobCard.tsx';
import { LiveNow } from './LiveNow.tsx';

// Each running job's latest step progress, from the daemon's live events.
function useLiveProgress() {
  const [live, setLive] = useState<Readonly<Record<string, StepProgress>>>({});
  useEffect(
    () =>
      window.api.onEvent((event) => {
        if (event.type === 'progress') {
          setLive((current) => ({ ...current, [event.jobId]: event }));
        }
      }),
    [],
  );
  return live;
}

// "Free space": deletes a finished job's source video after you confirm.
function FreeSpace({ job }: { readonly job: Job }) {
  const [confirming, setConfirming] = useState(false);
  const run = useRun();
  const free = () =>
    run(
      () => window.api.freeJob(job.id),
      (bytes) => `Freed ${formatBytes(bytes)}`,
      'jobs',
    );
  if (job.freedAt) {
    return <span className="w-[104px] text-right text-[12.5px] text-fg3">Space freed</span>;
  }
  return (
    <>
      <Button small icon="drive" onClick={() => setConfirming(true)}>
        Free space
      </Button>
      {confirming && (
        <Confirm
          title="Delete the source video?"
          ok="Delete and free space"
          danger
          onConfirm={() => void free()}
          onClose={() => setConfirming(false)}
        >
          Your finished Shorts stay. Running this job again would need a fresh download.
        </Confirm>
      )}
    </>
  );
}

// A finished job; one that made no Shorts says why and can be retried (a fixed step reruns).
function FinishedRow({
  job,
  name,
  shorts,
  onRetry,
}: {
  readonly job: Job;
  readonly name: string;
  readonly shorts: number;
  readonly onRetry: () => void;
}) {
  const log = loaded(useJobLog(job));
  const done = new Date(finishedAt(job)).toISOString();
  return (
    <div className="border-line border-b px-5 py-3 last:border-0">
      <div className="flex items-center gap-4">
        <Avatar name={name} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">
            {name}: {log?.title ?? 'Stream'}
          </div>
          <div className="text-[12.5px] text-fg3">
            Finished {dayLabel(done, new Date())} {timeOf(done)}, made {shorts} Shorts
          </div>
        </div>
        <Badge tone="ok" icon="okc">
          Done
        </Badge>
        {log?.noShorts && (
          <Button small icon="refresh" onClick={onRetry}>
            Retry
          </Button>
        )}
        <FreeSpace job={job} />
      </div>
      {log?.noShorts && (
        <p className="mt-3 flex items-start gap-3 rounded-lg border border-warn/25 bg-warn/6 px-4 py-3 text-[13.5px]">
          <Icon name="alert" className="mt-0.5 size-4 shrink-0 text-warn" />
          {log.noShorts}
        </p>
      )}
    </div>
  );
}

function Finished({
  jobs,
  name,
  onRetry,
}: {
  readonly jobs: readonly Job[];
  readonly name: (job: Job) => string;
  readonly onRetry: (job: Job) => void;
}) {
  const clips = loaded(useLiveLoad(fetches.clips, 'clips').load) ?? [];
  const [shown, setShown] = useState(true);
  return (
    <>
      <SectionTitle
        right={
          <Button variant="ghost" small onClick={() => setShown(!shown)}>
            {shown ? 'Hide' : 'Show'}
          </Button>
        }
      >
        Finished <span className="tnum ml-1 font-normal text-fg3">{jobs.length}</span>
      </SectionTitle>
      {shown && jobs.length > 0 && (
        <div className="card overflow-hidden">
          {jobs.map((job) => {
            const own = clips.filter((c) => c.jobId === job.id);
            return (
              <Fragment key={job.id}>
                <FinishedRow
                  job={job}
                  name={name(job)}
                  shorts={own.length}
                  onRetry={() => onRetry(job)}
                />
                <DriveLinks clips={own} />
              </Fragment>
            );
          })}
        </div>
      )}
    </>
  );
}

function useJobActions() {
  const run = useRun();
  return {
    retry: (job: Job) => run(() => window.api.retryJob(job.id), 'Job queued again', 'jobs'),
    start: (job: Job) => run(() => window.api.startJob(job.id), 'Job started', 'jobs'),
    cancel: (job: Job) => run(() => window.api.cancelJob(job.id), 'Job cancelled', 'jobs'),
    remove: (job: Job) => run(() => window.api.deleteJob(job.id), 'Job deleted', 'jobs'),
    removeAll: (jobs: readonly Job[]) =>
      run(
        async () => {
          for (const job of jobs) {
            await window.api.deleteJob(job.id);
          }
        },
        `${jobs.length} failed jobs deleted`,
        'jobs',
      ),
  };
}

const NoJobs = ({ onClip }: { readonly onClip: () => void }) => (
  <EmptyState
    icon="queue"
    title="The queue is clear"
    actions={
      <Button variant="primary" icon="scissors" onClick={onClip}>
        Clip a stream
      </Button>
    }
  >
    Autonomous mode checks your sources for new streams. To clip something now, paste a stream link.
  </EmptyState>
);

function Jobs({ jobs, onClip }: { readonly jobs: readonly Job[]; readonly onClip: () => void }) {
  const sources = loaded(useLoad(fetches.sources).load) ?? [];
  const live = useLiveProgress();
  const actions = useJobActions();
  const name = (job: Job) => sources.find((s) => s.id === job.sourceId)?.name ?? 'Pasted link';
  if (!jobs.length) {
    return <NoJobs onClip={onClip} />;
  }
  const failed = jobs.filter((j) => j.status === 'failed');
  return (
    <>
      {failed.length > 1 && (
        <div className="mb-3 flex justify-end">
          <Button variant="ghost" small icon="xc" onClick={() => void actions.removeAll(failed)}>
            Delete {failed.length} failed jobs
          </Button>
        </div>
      )}
      <div className="flex flex-col gap-4">
        {jobs
          .filter((j) => j.status !== 'done')
          .map((job) => (
            <JobCard
              key={job.id}
              job={job}
              name={name(job)}
              live={live[job.id] ?? null}
              onRetry={() => void actions.retry(job)}
              onStart={() => void actions.start(job)}
              onCancel={() => void actions.cancel(job)}
              onDelete={() => void actions.remove(job)}
            />
          ))}
      </div>
      <Finished
        jobs={jobs.filter((j) => j.status === 'done')}
        name={name}
        onRetry={(job) => void actions.retry(job)}
      />
    </>
  );
}

const subtitle = (jobs: readonly Job[]) => {
  const count = (status: Job['status']) => jobs.filter((j) => j.status === status).length;
  return `${count('running')} running, ${count('waiting_for_quota')} waiting, ${count('pending')} queued`;
};

// Pause or resume clipping (saved at once). A running job goes back in the queue and resumes from
// its finished steps.
function PauseClipping({ paused }: { readonly paused: boolean }) {
  const run = useRun();
  const set = (pause: boolean) =>
    run(
      () => updateSettings((s) => ({ ...s, clippingPaused: pause })),
      pause ? 'Clipping paused' : 'Clipping resumed',
      'settings',
    );
  return (
    <Button
      icon={paused ? 'play' : 'pause'}
      variant={paused ? 'primary' : 'secondary'}
      onClick={() => void set(!paused)}
    >
      {paused ? 'Resume clipping' : 'Pause clipping'}
    </Button>
  );
}

export function Queue({ onClip }: { readonly onClip: () => void }) {
  const { load, reload } = useLiveLoad(fetches.jobs, 'jobs');
  const jobs = loaded(load);
  const paused = loaded(useLiveLoad(fetches.settings, 'settings').load)?.clippingPaused;
  return (
    <Page
      title="Queue"
      subtitle={
        [paused && 'Clipping paused', jobs && subtitle(jobs)].filter(Boolean).join(' · ') ||
        undefined
      }
      actions={
        <>
          {paused !== undefined && <PauseClipping paused={paused} />}
          <Button icon="scissors" onClick={onClip}>
            Clip a stream
          </Button>
        </>
      }
    >
      <LiveNow />
      <Loaded load={load} onRetry={() => void reload()}>
        {(all) => <Jobs jobs={all} onClip={onClip} />}
      </Loaded>
    </Page>
  );
}
