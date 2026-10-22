// Winners and losers among a channel's posted Shorts, and when a channel learns a new style from
// them (product-plan §6 S13). Pure.
import { type Label, MIN_TO_LEARN } from '@snipster/shared';

// The latest Shorts only: what worked months ago may not work now.
export const LEARN_POOL = 60;
// New Shorts with final stats since the last learned version before learning again.
const MIN_NEW = 5;
const WEEK_MS = 7 * 24 * 60 * 60_000;

type Rankable = {
  readonly post: { readonly id: string; readonly slotAt: string };
  readonly stats: { readonly avgViewPct: number; readonly engagedViews: number };
};

// The top quarter by average view percentage (then engaged views) win; the bottom quarter lose.
// Winners first, best first; none under the minimum.
export function labelPosts<T extends Rankable>(items: readonly T[]): (T & { label: Label })[] {
  const pool = [...items]
    .sort((a, b) => b.post.slotAt.localeCompare(a.post.slotAt))
    .slice(0, LEARN_POOL);
  if (pool.length < MIN_TO_LEARN) {
    return [];
  }
  const ranked = pool.sort(
    (a, b) =>
      b.stats.avgViewPct - a.stats.avgViewPct || b.stats.engagedViews - a.stats.engagedViews,
  );
  const quarter = Math.floor(ranked.length / 4);
  return [
    ...ranked.slice(0, quarter).map((item) => ({ ...item, label: 'winner' as const })),
    ...ranked.slice(-quarter).map((item) => ({ ...item, label: 'loser' as const })),
  ];
}

type LearnState = {
  // The niche's Shorts with final stats, and those published since its last learned version.
  readonly finals: number;
  readonly newSince: number;
  // When the niche last learned (null: never). Measured from the newest version, not the active
  // one, so rolling back doesn't make it learn again at once.
  readonly lastVersionAt: string | null;
  readonly now: Date;
  // Learn now (the Stats screen): skips the wait, never the minimum.
  readonly force?: boolean;
};

export function shouldLearn(state: LearnState): boolean {
  if (state.finals < MIN_TO_LEARN) {
    return false;
  }
  if (state.force) {
    return true;
  }
  const weekPassed =
    state.lastVersionAt === null ||
    state.now.getTime() - Date.parse(state.lastVersionAt) >= WEEK_MS;
  return weekPassed && state.newSince >= MIN_NEW;
}

// Shorts with final stats a learned version needs before it is judged.
const MIN_TO_JUDGE = 10;

type Results = {
  readonly active: boolean;
  readonly shorts: number;
  // Of its Shorts with final stats (null: none).
  readonly avgViewPct: number | null;
};

// Whether the newest learned version stays, against the version it replaced (null: not yet).
// ponytail: any drop rolls back; add a margin if rollbacks flip on noise.
export function judgeVersion(newest: Results, previous: Results): 'keep' | 'rollBack' | null {
  if (!newest.active || newest.shorts < MIN_TO_JUDGE || newest.avgViewPct === null) {
    return null;
  }
  return previous.avgViewPct !== null && newest.avgViewPct < previous.avgViewPct
    ? 'rollBack'
    : 'keep';
}
