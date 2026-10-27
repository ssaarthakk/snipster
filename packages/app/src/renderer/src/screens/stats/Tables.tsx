// The style versions a channel learned (with their notes, and switching between them) and its
// published Shorts with their first week's numbers.
import type { StatsRow, VersionSummary } from '@snipster/shared';
import { useState } from 'react';
import { Icon } from '../../components/icons.tsx';
import { Badge, Bar, Button } from '../../components/ui.tsx';
import { versionName } from './Chart.tsx';

const percent = (n: number | null) => (n === null ? '–' : `${Math.round(n)}%`);
const compact = (n: number) =>
  new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);

// How much of its Shorts people watched, and whether it's in use.
function Score({
  version,
  onUse,
}: {
  readonly version: VersionSummary;
  readonly onUse: () => void;
}) {
  return (
    <>
      <div className="flex w-[200px] items-center gap-3">
        <div className="flex-1">
          <Bar
            percent={Math.min(100, version.avgViewPct ?? 0)}
            tone={version.active ? 'accent' : 'neutral'}
          />
        </div>
        <span className="tnum w-[86px] text-right text-[13px]">
          {percent(version.avgViewPct)} watched
        </span>
      </div>
      <div className="flex w-[140px] justify-end">
        {version.active ? (
          <Badge tone="accent" icon="check">
            In use
          </Badge>
        ) : (
          <Button small onClick={onUse}>
            Use this version
          </Button>
        )}
      </div>
    </>
  );
}

function VersionRow({
  version,
  onUse,
}: {
  readonly version: VersionSummary;
  readonly onUse: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-line border-b last:border-0">
      <div className="flex items-center gap-4 px-5 py-3.5">
        <Button
          variant="icon"
          icon={open ? 'down' : 'right'}
          className="-ml-1.5 !size-7"
          aria-expanded={open}
          aria-label={open ? 'Hide notes' : 'Show notes'}
          onClick={() => setOpen(!open)}
        />
        <div className="min-w-0 flex-1">
          <div className="font-medium">{versionName(version)}</div>
          <div className="text-[12.5px] text-fg3">{version.shorts} Shorts with final stats</div>
        </div>
        <Score version={version} onUse={onUse} />
      </div>
      {open && (
        <ul className="flex list-disc flex-col gap-1.5 px-5 pb-4 pl-[60px] text-[13.5px] text-fg2 marker:text-fg3">
          {(version.notes || 'No notes.')
            .split('\n')
            .filter(Boolean)
            .map((note) => (
              <li key={note}>{note.replace(/^[-•]\s*/, '')}</li>
            ))}
        </ul>
      )}
    </div>
  );
}

export function Versions({
  versions,
  onUse,
}: {
  readonly versions: readonly VersionSummary[];
  readonly onUse: (v: VersionSummary) => void;
}) {
  return (
    <div className="card overflow-hidden">
      {[...versions].reverse().map((v) => (
        <VersionRow key={v.id ?? 'start'} version={v} onUse={() => onUse(v)} />
      ))}
    </div>
  );
}

type Key = 'date' | 'views' | 'watched' | 'likes' | 'subs';

const VALUE: Record<Key, (r: StatsRow) => number> = {
  date: (r) => Date.parse(r.slotAt),
  views: (r) => r.stats?.views ?? -1,
  watched: (r) => r.stats?.avgViewPct ?? -1,
  likes: (r) => r.stats?.likes ?? -1,
  subs: (r) => r.stats?.subsGained ?? -1,
};

function Header({
  label,
  k,
  sort,
  onSort,
}: {
  readonly label: string;
  readonly k: Key;
  readonly sort: Key;
  readonly onSort: (k: Key) => void;
}) {
  return (
    <th scope="col" className="px-3 py-2.5 text-right font-normal">
      <button
        type="button"
        onClick={() => onSort(k)}
        className={`inline-flex items-center gap-1 hover:text-fg ${sort === k ? 'text-fg' : ''}`}
      >
        {label}
        {sort === k && <Icon name="down" className="size-3" />}
      </button>
    </th>
  );
}

function Row({ row }: { readonly row: StatsRow }) {
  const s = row.stats;
  return (
    <tr className="border-line border-b last:border-0 hover:bg-fg/2">
      <td className="max-w-[340px] px-5 py-3">
        <div className="truncate font-medium">{row.title}</div>
        <div className="text-[12px] text-fg3">
          {new Date(row.slotAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
          {s && !s.final ? ', first week so far' : ''}
          {row.gate === 'held' ? `, held for ${row.heldFor.join(', ')}` : ''}
        </div>
      </td>
      <td className="tnum px-3 text-right">{s ? compact(s.views) : '–'}</td>
      <td className="tnum px-3 text-right">{s ? percent(s.avgViewPct) : '–'}</td>
      <td className="tnum px-3 text-right">{s ? compact(s.likes) : '–'}</td>
      <td className="tnum px-3 text-right">{s ? `+${s.subsGained}` : '–'}</td>
      <td className="px-3">
        {row.label === 'winner' ? (
          <Badge tone="ok" icon="up">
            Winner
          </Badge>
        ) : row.label === 'loser' ? (
          <Badge tone="bad" icon="dn">
            Loser
          </Badge>
        ) : (
          <span className="text-[12.5px] text-fg3">{s ? 'Average' : 'From day 2'}</span>
        )}
      </td>
      <td className="px-3 text-right">
        <Button
          variant="icon"
          icon="external"
          aria-label="Open on YouTube"
          onClick={() =>
            void window.api.openExternal(`https://www.youtube.com/shorts/${row.videoId}`)
          }
        />
      </td>
    </tr>
  );
}

export function ShortsTable({ rows }: { readonly rows: readonly StatsRow[] }) {
  const [sort, setSort] = useState<Key>('date');
  const sorted = [...rows].sort((a, b) => VALUE[sort](b) - VALUE[sort](a));
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-[13.5px]">
        <thead className="border-line border-b text-[12px] text-fg3">
          <tr>
            <th scope="col" className="px-5 py-2.5 text-left font-normal">
              <button
                type="button"
                onClick={() => setSort('date')}
                className={`hover:text-fg ${sort === 'date' ? 'text-fg' : ''}`}
              >
                Short
              </button>
            </th>
            <Header label="Views" k="views" sort={sort} onSort={setSort} />
            <Header label="Watched" k="watched" sort={sort} onSort={setSort} />
            <Header label="Likes" k="likes" sort={sort} onSort={setSort} />
            <Header label="Subscribers" k="subs" sort={sort} onSort={setSort} />
            <th scope="col" className="px-3 py-2.5 text-left font-normal">
              Result
            </th>
            <th className="px-3">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <Row key={row.postId} row={row} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
