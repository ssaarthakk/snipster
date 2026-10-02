// S7 rank: bias-controlled pairwise tournament over the merged candidates (product-plan §6 S7).
import { basename, join } from 'node:path';
import {
  DiscoverOutputSchema,
  type Match,
  type MergedCandidate,
  MergedSchema,
  MetadataSchema,
  pairVerdictsSchema,
  type Ranking,
  type SentenceRange,
  type StepModel,
} from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import { startOf } from '../moments/merge.ts';
import { clock, tagger } from '../moments/tagged-transcript.ts';
import {
  applyRound,
  type Pairing,
  pairRound,
  type Round,
  ranked,
  resolveWinner,
  roundsFor,
  seededRandom,
  standingsOf,
} from '../moments/tournament.ts';
import type { WorkerContext } from '../worker.ts';
import {
  candidatesFile,
  freshLog,
  LLM_SETTINGS,
  loadTagInputs,
  promptParams,
  TAG_INPUT_FILES,
} from './discover.ts';

type Verdict = { readonly winner: 'A' | 'B'; readonly close: boolean; readonly reason: string };
type Judge = (pairs: readonly Pairing[]) => Promise<Verdict[]>;

function candidateText(candidate: MergedCandidate, range: (r: SentenceRange) => string): string {
  const where = `${clock(startOf(candidate.spans))}, ${Math.round(candidate.durationS)} s`;
  return [`### ${candidate.id} (${where})`, ...candidate.ranges.map(range)].join('\n');
}

// One call judges every pair of a round; verdicts come back in pair order.
function judgeWith(
  ctx: WorkerContext,
  prompt: (pairs: readonly Pairing[]) => string,
  logPath: string,
  llm: StepModel,
): Judge {
  return async (pairs) => {
    const answer = await runLlm(
      {
        schema: pairVerdictsSchema(pairs.length),
        systemPrompt: promptText('rank-system'),
        prompt: prompt(pairs),
        logPath,
        ...llm,
      },
      ctx.run,
    );
    // The schema guarantees one verdict per pair.
    return answer.verdicts.toSorted((x, y) => x.pair - y.pair);
  };
}

// Close calls are asked again with A and B swapped; a flipped answer becomes a tie.
export async function judgeRound(judge: Judge, round: Round): Promise<Match[]> {
  const first = await judge(round.pairs);
  const close = round.pairs.filter((_, i) => first[i]?.close);
  const again = close.length ? await judge(close.map((p) => ({ a: p.b, b: p.a }))) : [];
  return round.pairs.map((pair, i) => {
    const verdict = first[i];
    if (!verdict) {
      throw new Error(`No verdict for pair ${i + 1}`);
    }
    const reversed = again[close.indexOf(pair)]?.winner;
    return {
      ...pair,
      winner: resolveWinner(pair, verdict.winner, reversed),
      reason: verdict.reason,
    };
  });
}

async function runTournament(
  jobDir: string,
  candidates: readonly MergedCandidate[],
  judge: Judge,
): Promise<Ranking> {
  const random = seededRandom(basename(jobDir));
  let standings = standingsOf(candidates);
  const rounds: Match[][] = [];
  for (let r = 0; r < roundsFor(candidates.length); r++) {
    const round = pairRound(standings, random);
    const matches = await judgeRound(judge, round);
    standings = applyRound(standings, round, matches);
    rounds.push(matches);
  }
  return { order: ranked(standings).map((s) => ({ id: s.id, points: s.points })), rounds };
}

export function rankStep(ctx: WorkerContext, llm: StepModel = LLM_SETTINGS): Step {
  return {
    name: 'rank',
    version: 1,
    params: promptParams(['rank-system', 'rank'], llm),
    inputs: ['metadata.json', 'merged.json', candidatesFile('story'), ...TAG_INPUT_FILES],
    outputs: ['ranking.json'],
    run: async (jobDir) => {
      const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
      const metadata = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
      const story = await readJson(join(jobDir, candidatesFile('story')), DiscoverOutputSchema);
      const text = tagger(
        await loadTagInputs(jobDir),
        new Map(story.speakers.map((s) => [s.id, s.name])),
      );
      const byId = new Map(candidates.map((c) => [c.id, c]));
      // Candidates are listed by id (start time), never in A/B order.
      const prompt = (pairs: readonly Pairing[]) => {
        const shown = [...new Set(pairs.flatMap((p) => [p.a, p.b]))].sort();
        return renderPrompt('rank', {
          title: metadata.title,
          channel: metadata.channel ?? 'unknown',
          candidates: shown
            .flatMap((id) => byId.get(id) ?? [])
            .map((c) => candidateText(c, text.range))
            .join('\n\n'),
          pairCount: pairs.length,
          pairs: pairs.map((p, i) => `Pair ${i + 1}: A = ${p.a}, B = ${p.b}`).join('\n'),
        });
      };
      const judge = judgeWith(ctx, prompt, await freshLog(jobDir, 'rank'), llm);
      await writeJson(join(jobDir, 'ranking.json'), await runTournament(jobDir, candidates, judge));
    },
  };
}
