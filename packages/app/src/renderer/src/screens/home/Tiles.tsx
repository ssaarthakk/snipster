// Home's three tiles: the running job, the next post, and how the current style does.
import {
  type Channel,
  formatDuration,
  type Job,
  MIN_TO_LEARN,
  type Post,
  type StatsResponse,
} from '@snipster/shared';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '../../components/icons.tsx';
import { Bar } from '../../components/ui.tsx';
import { dayLabel, timeOf } from '../../lib/dates.ts';
import { PHASES, phaseOf } from '../../lib/phases.ts';
import { progressView } from '../../lib/progress-view.ts';
import type { Go } from '../../lib/screens.ts';
import { useJobLog } from '../../lib/use-job-log.ts';
import { loaded } from '../../lib/use-load.ts';

function Tile({
  icon,
  label,
  onClick,
  children,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="card flex min-h-[152px] flex-col gap-3 p-5 text-left transition hover:border-line-strong hover:bg-raised/40"
    >
      <div className="flex w-full items-center gap-2 text-[13px] text-fg2">
        <Icon name={icon} />
        {label}
        <Icon name="right" className="ml-auto size-4 text-fg3" />
      </div>
      {children}
    </button>
  );
}

function RunningJob({ job, name }: { readonly job: Job; readonly name: string }) {
  const log = loaded(useJobLog(job));
  const view = progressView(job, log?.durationS ?? null, null, Date.now());
  const phase = view ? PHASES[phaseOf(view.step)]?.label : null;
  return (
    <>
      <div className="w-full truncate font-medium">
        {name}
        {log?.title ? `: ${log.title}` : ''}
      </div>
      <div className="mt-auto w-full">
        <Bar percent={view?.overall == null ? null : view.overall * 100} />
        <div className="tnum mt-2 flex justify-between text-[12.5px] text-fg2">
          <span>
            {job.status === 'waiting_for_quota'
              ? 'Waiting for a limit'
              : `${phase ?? 'Starting'} phase`}
          </span>
          <span>{view?.leftS == null ? '' : `${formatDuration(view.leftS)} left`}</span>
        </div>
      </div>
    </>
  );
}

const ACTIVE = new Set(['running', 'waiting_for_quota']);

export function QueueTile({
  jobs,
  sourceName,
  go,
}: {
  readonly jobs: readonly Job[];
  readonly sourceName: (id: string | null) => string;
  readonly go: Go;
}) {
  const current = jobs.find((j) => ACTIVE.has(j.status));
  const running = jobs.filter((j) => ACTIVE.has(j.status)).length;
  const waiting = jobs.filter((j) => j.status === 'pending').length;
  return (
    <Tile icon="queue" label="Queue" onClick={() => go('queue')}>
      {current ? (
        <RunningJob job={current} name={sourceName(current.sourceId)} />
      ) : (
        <div className="text-fg2">Nothing running</div>
      )}
      <div className="text-[12.5px] text-fg3">
        {running} running, {waiting} waiting
      </div>
    </Tile>
  );
}

const UPCOMING = new Set(['scheduled', 'uploading', 'uploaded']);
const WEEK_MS = 7 * 86_400_000;

export function NextPostTile({
  posts,
  channels,
  go,
}: {
  readonly posts: readonly Post[];
  readonly channels: readonly Channel[];
  readonly go: Go;
}) {
  const now = new Date();
  const upcoming = posts
    .filter((p) => UPCOMING.has(p.state) && Date.parse(p.slotAt) > now.getTime())
    .sort((a, b) => a.slotAt.localeCompare(b.slotAt));
  const next = upcoming[0];
  const week = upcoming.filter((p) => Date.parse(p.slotAt) - now.getTime() < WEEK_MS).length;
  const channel = channels.find((c) => c.niche === next?.niche)?.title ?? next?.niche;
  return (
    <Tile icon="calendar" label="Next post" onClick={() => go('posts')}>
      {next ? (
        <>
          <div className="line-clamp-2 font-medium leading-snug">{next.title}</div>
          <div className="mt-auto flex w-full items-center justify-between gap-2">
            <span className="tnum text-[13px]">
              {dayLabel(next.slotAt, now)}, {timeOf(next.slotAt)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[12.5px] text-fg2">
              <Icon name="youtube" className="size-3.5" />
              {channel}
            </span>
          </div>
          <div className="text-[12.5px] text-fg3">{week} upcoming this week</div>
        </>
      ) : (
        <div className="text-fg2">Nothing scheduled</div>
      )}
    </Tile>
  );
}

export function StatsTile({
  stats,
  channels,
  go,
}: {
  readonly stats: StatsResponse | undefined;
  readonly channels: readonly Channel[];
  readonly go: Go;
}) {
  const niche = channels[0]?.niche ?? 'streamers';
  const versions = stats?.versions.filter((v) => v.niche === niche) ?? [];
  const active = versions.find((v) => v.active);
  const before = active ? versions[versions.indexOf(active) - 1] : undefined;
  const delta =
    active?.avgViewPct != null && before?.avgViewPct != null
      ? Math.round(active.avgViewPct - before.avgViewPct)
      : null;
  const finals = stats?.rows.filter((r) => r.niche === niche && r.stats?.final).length ?? 0;
  const title = channels[0]?.title ?? niche;
  return (
    <Tile icon="chart" label={`Stats, ${title}`} onClick={() => go('stats')}>
      <div className="flex items-baseline gap-2">
        <span className="tnum font-semibold text-[30px] leading-none tracking-[-0.02em]">
          {active?.avgViewPct == null ? '–' : `${Math.round(active.avgViewPct)}%`}
        </span>
        {delta !== null && (
          <span className={`text-[13px] ${delta >= 0 ? 'text-ok' : 'text-bad'}`}>
            {delta >= 0 ? '↑' : '↓'} {Math.abs(delta)} pts
          </span>
        )}
      </div>
      <div className="text-[13px] text-fg2">Average watched with the current style</div>
      <div className="mt-auto w-full">
        <Bar percent={Math.min(100, (finals / MIN_TO_LEARN) * 100)} tone="neutral" />
        <div className="tnum mt-1.5 text-[12.5px] text-fg3">
          {Math.min(finals, MIN_TO_LEARN)} of {MIN_TO_LEARN} Shorts until the next learning round
        </div>
      </div>
    </Tile>
  );
}
