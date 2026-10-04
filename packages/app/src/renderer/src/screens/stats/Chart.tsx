// "Watched per Short": a dot per Short, segments per style version with their average, the version
// in use in the accent color.
import type { StatsRow, VersionSummary } from '@snipster/shared';
import { CHART, chart } from '../../lib/chart.ts';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export const versionName = (v: Pick<VersionSummary, 'createdAt' | 'basedOn'>) =>
  v.createdAt ? `Learned ${day(v.createdAt)} from ${v.basedOn} Shorts` : 'Starting profile';

const SMALL = { fontSize: 11 };
const BOLD = { fontSize: 11, fontWeight: 600 };
const COLOR = {
  accent: 'var(--color-accent)',
  ink: 'var(--color-accent-ink)',
  fg2: 'var(--color-fg2)',
  fg3: 'var(--color-fg3)',
};

type Geometry = ReturnType<typeof chart>;
type Segment = Geometry['segments'][number];

function Legend() {
  const item = (swatch: string, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={swatch} />
      {label}
    </span>
  );
  return (
    <div className="flex items-center gap-4 text-[12px] text-fg2">
      {item('size-2.5 rounded-full bg-accent', 'Current style')}
      {item('size-2.5 rounded-full bg-fg3', 'Earlier styles')}
      {item('w-4 border-fg2 border-t-2', 'Style average')}
    </div>
  );
}

function GridLines({ geometry }: { readonly geometry: Geometry }) {
  return geometry.grid.map((g) => (
    <g key={g}>
      <line
        x1={CHART.left}
        x2={CHART.right}
        y1={geometry.y(g)}
        y2={geometry.y(g)}
        stroke="var(--color-line)"
      />
      <text
        x={CHART.left - 8}
        y={geometry.y(g) + 4}
        textAnchor="end"
        fill={COLOR.fg3}
        style={SMALL}
      >
        {g}%
      </text>
    </g>
  ));
}

function SegmentMarks({
  s,
  current,
  label,
}: {
  readonly s: Segment;
  readonly current: boolean;
  readonly label: string;
}) {
  const ink = current ? COLOR.ink : COLOR.fg2;
  return (
    <g>
      {s.divider !== null && (
        <line
          x1={s.divider}
          x2={s.divider}
          y1={CHART.top - 14}
          y2={CHART.bottom}
          stroke="var(--color-line-strong)"
          strokeDasharray="3 4"
        />
      )}
      <text
        x={(s.divider ?? CHART.left) + 6}
        y={CHART.top - 4}
        fill={current ? ink : COLOR.fg3}
        style={SMALL}
      >
        {label}
      </text>
      <line
        x1={s.x1}
        x2={s.x2}
        y1={s.y}
        y2={s.y}
        stroke={current ? COLOR.accent : COLOR.fg2}
        strokeWidth={2}
        strokeDasharray={current ? undefined : '6 4'}
      />
      <text x={s.x2 + 2} y={s.y - 6} textAnchor="end" fill={ink} style={BOLD}>
        avg {s.avg}%
      </text>
    </g>
  );
}

function Dates({
  geometry,
  rows,
}: {
  readonly geometry: Geometry;
  readonly rows: readonly StatsRow[];
}) {
  const last = rows.length - 1;
  return [...new Set([0, Math.floor(last / 2), last])].map((i) => (
    <text
      key={i}
      x={geometry.dots[i]?.x}
      y={CHART.height - 8}
      textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'}
      fill={COLOR.fg3}
      style={SMALL}
    >
      {day(rows[i]?.slotAt ?? '')}
    </text>
  ));
}

export function WatchedChart({
  rows,
  versions,
}: {
  readonly rows: readonly StatsRow[];
  readonly versions: readonly VersionSummary[];
}) {
  const shown = rows.filter((r) => r.stats !== null);
  const geometry = chart(
    shown.map((r) => ({ version: r.styleVersion, pct: r.stats?.avgViewPct ?? 0 })),
  );
  const active = versions.find((v) => v.active)?.id ?? null;
  const name = (id: string | null) => {
    const v = versions.find((x) => x.id === id);
    return v ? versionName(v).replace(/ from.*/, '') : 'Starting profile';
  };
  return (
    <section className="card mt-4 p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">Watched per Short</h2>
        <Legend />
      </div>
      <svg
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        className="h-auto w-full"
        role="img"
        aria-label="Percent watched for each Short, by style version"
      >
        <GridLines geometry={geometry} />
        {geometry.segments.map((s) => (
          <SegmentMarks key={s.from} s={s} current={s.version === active} label={name(s.version)} />
        ))}
        {geometry.dots.map((d, i) => (
          <circle
            key={shown[i]?.postId}
            cx={d.x}
            cy={d.y}
            r={3.5}
            fill={d.version === active ? COLOR.accent : COLOR.fg3}
            fillOpacity={d.version === active ? 1 : 0.7}
          >
            <title>{`${day(shown[i]?.slotAt ?? '')}: ${Math.round(d.pct)}% watched`}</title>
          </circle>
        ))}
        <Dates geometry={geometry} rows={shown} />
      </svg>
    </section>
  );
}
