// Scores a ranked video job against your ratings and, when listed, the creator's own Shorts
// (product-plan §13).
import { join } from 'node:path';
import {
  DiscoverOutputSchema,
  type Judgments,
  LENSES,
  type MergedCandidate,
  MergedSchema,
  RankingSchema,
  type Transcript,
  TranscriptSchema,
} from '@snipster/shared';
import { readJson } from '../json-file.ts';
import { spansOf } from '../moments/merge.ts';
import { candidatesFile } from '../steps/discover.ts';
import { renderedShorts } from '../steps/shorts.ts';
import { type JudgedScore, scoreJudged } from './judged.ts';
import { matchClip } from './match.ts';
import { type EpisodeScore, scoreEpisode } from './score.ts';

export type OfficialClip = { readonly url: string; readonly words: readonly string[] };

export type EpisodeEval = {
  // Your ratings of the finished Shorts (null before Phase 3 output exists) and of raw moments.
  readonly shorts: JudgedScore | null;
  readonly judged: JudgedScore;
  readonly official: EpisodeScore | null;
  readonly unmatched: readonly string[];
};

async function rankedCandidates(jobDir: string): Promise<MergedCandidate[]> {
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  const { order } = await readJson(join(jobDir, 'ranking.json'), RankingSchema);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  return order.flatMap((entry) => byId.get(entry.id) ?? []);
}

// Finished Shorts in rank order, each identified by the source spans it cuts.
async function rankedShorts(jobDir: string, merged: readonly MergedCandidate[]) {
  const lenses = new Map(merged.map((c) => [c.id, c.lenses]));
  const rendered = await renderedShorts(jobDir);
  return (
    rendered?.map((s) => ({ spans: s.spans, lenses: lenses.get(s.candidateId) ?? [] })) ?? null
  );
}

async function scoreOfficial(
  jobDir: string,
  transcript: Transcript,
  ranked: readonly MergedCandidate[],
  clips: readonly OfficialClip[],
) {
  const passes = await Promise.all(
    LENSES.map(async (lens) => {
      const output = await readJson(join(jobDir, candidatesFile(lens)), DiscoverOutputSchema);
      return output.candidates.map((c) => spansOf(transcript, c.ranges));
    }),
  );
  const matches = clips.map((clip) => ({ clip, match: matchClip(clip.words, transcript.words) }));
  const score = scoreEpisode({
    officials: matches.flatMap(({ match }) => (match ? [match.spans] : [])),
    ranked: ranked.map((c) => c.spans),
    passes,
  });
  return { score, unmatched: matches.filter((m) => !m.match).map((m) => m.clip.url) };
}

export type VideoJudgments = { readonly moments: Judgments; readonly shorts: Judgments };

export async function evaluateJob(
  jobDir: string,
  judgments: VideoJudgments,
  clips: readonly OfficialClip[],
): Promise<EpisodeEval> {
  const ranked = await rankedCandidates(jobDir);
  const judged = scoreJudged(ranked, judgments.moments);
  const finished = await rankedShorts(jobDir, ranked);
  const shorts = finished ? scoreJudged(finished, judgments.shorts) : null;
  if (!clips.length) {
    return { shorts, judged, official: null, unmatched: [] };
  }
  const transcript = await readJson(join(jobDir, 'transcript.json'), TranscriptSchema);
  const official = await scoreOfficial(jobDir, transcript, ranked, clips);
  return { shorts, judged, official: official.score, unmatched: official.unmatched };
}
