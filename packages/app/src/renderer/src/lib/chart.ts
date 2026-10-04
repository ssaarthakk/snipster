// Stats' "Watched per Short" chart: each Short a dot (how much of it people watched), in posting
// order, in segments by the style version it was made with, each with its average line.

export const CHART = { width: 760, height: 240, left: 40, right: 744, top: 26, bottom: 212 };

type Point = { readonly version: string | null; readonly pct: number };

const round10 = (n: number, up: boolean) => (up ? Math.ceil(n / 10) : Math.floor(n / 10)) * 10;

function scale(values: readonly number[]) {
  const lo = Math.min(30, round10(Math.min(...values) - 5, false));
  const hi = Math.max(90, round10(Math.max(...values) + 5, true));
  const y = (v: number) => CHART.bottom - ((v - lo) / (hi - lo)) * (CHART.bottom - CHART.top);
  return { lo, hi, y };
}

// Consecutive Shorts made with the same version, as [first index, last index].
function runs(points: readonly Point[]): [number, number][] {
  const out: [number, number][] = [];
  points.forEach((p, i) => {
    const last = out.at(-1);
    if (last && points[last[1]]?.version === p.version) {
      last[1] = i;
    } else {
      out.push([i, i]);
    }
  });
  return out;
}

export function chart(points: readonly Point[]) {
  const { lo, hi, y } = scale(points.map((p) => p.pct));
  const step = (CHART.right - CHART.left) / Math.max(1, points.length - 1);
  const x = (i: number) => CHART.left + i * step;
  const dots = points.map((p, i) => ({ x: x(i), y: y(p.pct), version: p.version, pct: p.pct }));
  const segments = runs(points).map(([from, to], i) => {
    const own = points.slice(from, to + 1);
    const avg = Math.round(own.reduce((s, p) => s + p.pct, 0) / own.length);
    return {
      version: points[from]?.version ?? null,
      from,
      to,
      avg,
      x1: x(from),
      x2: x(to),
      y: y(avg),
      // Halfway between this segment's first Short and the one before it.
      divider: i === 0 ? null : x(from) - step / 2,
    };
  });
  // Grid lines at three round values inside the scale.
  const grid = [1, 2, 3].map((k) => round10(lo + ((hi - lo) * k) / 4, false));
  return { dots, segments, grid, lo, hi, y };
}
