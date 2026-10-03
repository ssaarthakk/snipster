import {
  MIN_TO_LEARN,
  type StatsResponse,
  type StatsRow,
  type VersionSummary,
} from '@snipster/shared';
import { useState } from 'react';
import { Button, ErrorText, Loaded } from '../components/ui.tsx';
import { useLiveLoad } from '../lib/use-live.ts';
import { errorText } from '../lib/use-load.ts';

// Phase 8: how each posted Short did in its first week, and the styles learned from them.

const number = (n: number) =>
  new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const percent = (n: number | null) => (n === null ? '–' : `${Math.round(n)}%`);

const BADGE = {
  winner: 'bg-emerald-800 text-emerald-100',
  loser: 'bg-red-900 text-red-100',
} as const;

function ShortRow({ row }: { readonly row: StatsRow }) {
  const { stats } = row;
  const open = () => void window.api.openExternal(`https://www.youtube.com/shorts/${row.videoId}`);
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-lg border border-neutral-800 px-4 py-2">
      <span className="w-16 text-neutral-400 text-sm">{day(row.slotAt)}</span>
      <span className="min-w-0 flex-1 truncate text-sm">{row.title}</span>
      {stats ? (
        <span className="text-neutral-300 text-xs">
          {number(stats.views)} views · {percent(stats.avgViewPct)} watched · {number(stats.likes)}{' '}
          likes · +{stats.subsGained} subs
          {!stats.final && <span className="text-neutral-500"> (first week so far)</span>}
        </span>
      ) : (
        <span className="text-neutral-500 text-xs">numbers from day 2</span>
      )}
      {row.label && (
        <span className={`rounded px-2 py-0.5 text-xs ${BADGE[row.label]}`}>{row.label}</span>
      )}
      <Button onClick={open}>Open</Button>
    </li>
  );
}

// Runs a daemon call, then shows `done` and reloads (or shows the error).
type Act = (run: () => Promise<void>, done: string) => Promise<void>;

function VersionRow({ version, act }: { readonly version: VersionSummary; readonly act: Act }) {
  const name = version.createdAt
    ? `Learned ${day(version.createdAt)} from ${version.basedOn} Shorts`
    : 'Starting profile (from the niche’s top clip channels)';
  const use = () =>
    void act(
      () => window.api.setActiveStyle(version.niche, version.id),
      'New clips use this version.',
    );
  return (
    <li className="space-y-1 rounded-lg border border-neutral-800 px-4 py-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex-1 text-sm">{name}</span>
        <span className="text-neutral-400 text-xs">
          {version.shorts} Shorts with final stats · {percent(version.avgViewPct)} watched on
          average
        </span>
        {version.active ? (
          <span className="rounded bg-sky-800 px-2 py-0.5 text-sky-100 text-xs">in use</span>
        ) : (
          <Button onClick={use}>Use this version</Button>
        )}
      </div>
      <details className="text-neutral-400 text-xs">
        <summary className="cursor-pointer">Notes</summary>
        <p className="mt-1">{version.notes}</p>
      </details>
    </li>
  );
}

type NicheProps = { readonly niche: string; readonly data: StatsResponse; readonly act: Act };

function NicheStats({ niche, data, act }: NicheProps) {
  const rows = data.rows.filter((r) => r.niche === niche).reverse();
  const finals = rows.filter((r) => r.stats?.final).length;
  const learn = () =>
    void act(
      () => window.api.learnNow(niche),
      'Learning in the background; an alert says when it is done.',
    );
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-medium capitalize">{niche}</h3>
        <span className="text-neutral-400 text-sm">
          {finals} of {MIN_TO_LEARN} Shorts with final stats needed to learn; then it learns weekly.
        </span>
        <Button disabled={finals < MIN_TO_LEARN} onClick={learn}>
          Learn now
        </Button>
      </div>
      <ul className="space-y-2">
        {data.versions
          .filter((v) => v.niche === niche)
          .map((v) => (
            <VersionRow key={v.id ?? 'base'} version={v} act={act} />
          ))}
      </ul>
      {rows.length ? (
        <ul className="space-y-2">
          {rows.map((row) => (
            <ShortRow key={row.postId} row={row} />
          ))}
        </ul>
      ) : (
        <p className="text-neutral-400 text-sm">No published Shorts yet.</p>
      )}
    </section>
  );
}

const fetchStats = () => window.api.stats();

export function Stats() {
  const { load, reload } = useLiveLoad(fetchStats, 'stats');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act: Act = async (run, done) => {
    setError(null);
    try {
      await run();
      setMessage(done);
      await reload();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Loaded load={load}>
      {(data) => (
        <div className="space-y-8">
          <p className="text-neutral-400 text-sm">
            Each Short is judged on its first 7 days. The top quarter by how much of it people
            watched are winners, the bottom quarter losers; each channel learns its style from them.
          </p>
          {message && <p className="text-sky-300 text-sm">{message}</p>}
          <ErrorText message={error} />
          {[...new Set(data.versions.map((v) => v.niche))].map((niche) => (
            <NicheStats key={niche} niche={niche} data={data} act={act} />
          ))}
        </div>
      )}
    </Loaded>
  );
}
