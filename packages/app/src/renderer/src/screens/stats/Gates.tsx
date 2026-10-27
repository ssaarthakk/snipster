// "Safety check vs your call": did the Shorts you approved after a hold do as well as the ones the
// check cleared? Averages of final stats per group (lib/gates.ts).
import type { StatsRow } from '@snipster/shared';
import { Bar } from '../../components/ui.tsx';
import { type GateGroup, gateGroups, MIN_SHORTS } from '../../lib/gates.ts';

const compact = (n: number) =>
  new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function GroupRow({ group }: { readonly group: GateGroup }) {
  const enough = group.shorts >= MIN_SHORTS;
  return (
    <div className="flex items-center gap-4 border-line border-b px-5 py-3 last:border-0">
      <div className={`min-w-0 flex-1 ${group.sub ? 'pl-5 text-fg2' : 'font-medium'}`}>
        {group.label}
        <div className="font-normal text-[12.5px] text-fg3">
          {group.shorts} with final stats{enough ? '' : `, too few yet (${MIN_SHORTS} needed)`}
        </div>
      </div>
      <div className={`flex w-[200px] items-center gap-3 ${enough ? '' : 'opacity-50'}`}>
        <div className="flex-1">
          <Bar percent={Math.min(100, group.avgViewPct ?? 0)} tone="neutral" />
        </div>
        <span className="tnum w-[86px] text-right text-[13px]">
          {group.avgViewPct === null ? '–' : `${Math.round(group.avgViewPct)}% watched`}
        </span>
      </div>
      <span className={`tnum w-[90px] text-right text-[13px] ${enough ? '' : 'opacity-50'}`}>
        {group.avgViews === null ? '–' : `${compact(group.avgViews)} views`}
      </span>
    </div>
  );
}

export function Gates({ rows }: { readonly rows: readonly StatsRow[] }) {
  return (
    <div className="card overflow-hidden">
      {gateGroups(rows).map((g) => (
        <GroupRow key={g.key} group={g} />
      ))}
    </div>
  );
}
