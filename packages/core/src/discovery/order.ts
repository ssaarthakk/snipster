// Which found streams a night clips first (product-plan §10 Sources): creators never clipped get one
// try, most followers first; the others go by the views their Shorts got. Pure.
// ponytail: greedy after one try, so one bad night can bury a creator; try weaker creators again now
// and then (a bandit) if the Stats screen shows that happening.
import type { FoundVideo } from './youtube.ts';

export type Creator = {
  // Has had a job before.
  readonly clipped: boolean;
  // Only looked up for creators never clipped (null: not looked up).
  readonly followers: number | null;
  // Its posted Shorts' latest view counts.
  readonly views: readonly number[];
};

// Shorts with numbers before a creator's average counts; one job posts about 4.
const MIN_SHORTS = 3;

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

const average = (c: Creator) => (c.views.length >= MIN_SHORTS ? mean(c.views) : null);

// Focus: of the focus game (focus.ts), so it goes before every other stream.
export type FoundStream = FoundVideo & { readonly focus: boolean };
type Found = { readonly creator: Creator; readonly videos: readonly FoundStream[] };

const newestFirst = (a: FoundVideo, b: FoundVideo) => b.publishedAt.localeCompare(a.publishedAt);

// Focus streams before all others. Within each group, each creator's newest stream before anyone's
// second, so one busy creator can't take the night. Then never clipped (by followers) above clipped
// (by average views); a clipped creator whose numbers aren't in yet gets the median of the others.
export function orderFound<T extends Found>(found: readonly T[]): (T & { video: FoundStream })[] {
  const fallback = median(found.map((f) => average(f.creator)).filter((v) => v !== null));
  return found
    .flatMap((item) => {
      const c = item.creator;
      const tier = c.clipped ? 0 : 1;
      const value = c.clipped ? (average(c) ?? fallback) : (c.followers ?? 0);
      return [...Map.groupBy(item.videos, (v) => v.focus).values()].flatMap((videos) =>
        videos.toSorted(newestFirst).map((video, rank) => ({ item, video, rank, tier, value })),
      );
    })
    .sort(
      (a, b) =>
        Number(b.video.focus) - Number(a.video.focus) ||
        a.rank - b.rank ||
        b.tier - a.tier ||
        b.value - a.value ||
        newestFirst(a.video, b.video),
    )
    .map(({ item, video }) => ({ ...item, video }));
}
