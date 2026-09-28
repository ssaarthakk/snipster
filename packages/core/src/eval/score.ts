// Scores one episode's candidates against the creator's own Shorts (product-plan §13).
import type { Span } from '@snipster/shared';
import { duration, overlap } from '../moments/merge.ts';

// A candidate "finds" an official Short when it covers most of it without being mostly
// something else. Candidates run longer than the final cut, hence the looser second bound.
const OFFICIAL_COVERED = 0.5;
const CANDIDATE_USED = 0.25;

type Spans = readonly Span[];

export const finds = (candidate: Spans, official: Spans) => {
  const shared = overlap(candidate, official);
  return (
    shared >= OFFICIAL_COVERED * duration(official) &&
    shared >= CANDIDATE_USED * duration(candidate)
  );
};

type EpisodeRun = {
  readonly officials: readonly Spans[];
  // Merged candidates in ranking order.
  readonly ranked: readonly Spans[];
  // Raw candidates of each discovery pass (in LENSES order), before merging and filtering.
  readonly passes: readonly (readonly Spans[])[];
};

// Counts, so episodes add up; rates are computed in the report.
export type EpisodeScore = {
  readonly officials: number;
  readonly found: number;
  readonly top5: number;
  readonly top8: number;
  readonly reciprocalRanks: number;
  // Found by each discovery pass alone, in LENSES order.
  readonly byPass: readonly number[];
};

export function scoreEpisode(run: EpisodeRun): EpisodeScore {
  const ranks = run.officials.map((official) => run.ranked.findIndex((c) => finds(c, official)));
  const within = (n: number) => ranks.filter((rank) => rank >= 0 && rank < n).length;
  return {
    officials: run.officials.length,
    found: within(Number.POSITIVE_INFINITY),
    top5: within(5),
    top8: within(8),
    reciprocalRanks: ranks.reduce((sum, rank) => sum + (rank >= 0 ? 1 / (rank + 1) : 0), 0),
    byPass: run.passes.map(
      (pass) => run.officials.filter((official) => pass.some((c) => finds(c, official))).length,
    ),
  };
}
