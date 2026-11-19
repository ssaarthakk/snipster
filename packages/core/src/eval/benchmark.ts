// The safety gate against real audiences (Phase 5 plan amendment): clip channels' most- and
// least-viewed Shorts are all published, working Shorts, so the gate should pass nearly all of
// them. How often it holds them is its false-alarm rate, by failure kind.
import { FAILURES, type Failure, type Judgement, type Reference } from '@snipster/shared';

export type BenchmarkResult = {
  readonly side: 'hit' | 'flop';
  readonly reference: Reference;
  readonly judgement: Judgement;
};

type Side = BenchmarkResult['side'];

export type BenchmarkScore = {
  readonly judged: Readonly<Record<Side, number>>;
  readonly held: Readonly<Record<Side, number>>;
  // How often each failure kind was reported, over all judged Shorts.
  readonly failures: Readonly<Record<Failure, number>>;
};

export function scoreBenchmark(results: readonly BenchmarkResult[]): BenchmarkScore {
  const count = (side: Side, test: (r: BenchmarkResult) => boolean) =>
    results.filter((r) => r.side === side && test(r)).length;
  const failures: Record<Failure, number> = {
    framing: 0,
    ending: 0,
    captions: 0,
    title: 0,
    context: 0,
  };
  for (const { kind } of results.flatMap((r) => r.judgement.failures)) {
    // A reference Short is judged alone, so it never carries a `moment` flag.
    if (kind !== 'moment') {
      failures[kind] += 1;
    }
  }
  return {
    judged: { hit: count('hit', () => true), flop: count('flop', () => true) },
    held: {
      hit: count('hit', (r) => r.judgement.verdict === 'hold'),
      flop: count('flop', (r) => r.judgement.verdict === 'hold'),
    },
    failures,
  };
}

const share = (part: number, of: number) => (of ? `${Math.round((100 * part) / of)}%` : '–');

export function formatBenchmark(niche: string, date: string, score: BenchmarkScore): string {
  const { judged, held } = score;
  return [
    `# Safety gate vs real Shorts: ${niche} (${date})`,
    '',
    "Clip channels' most- and least-viewed Shorts are all real, published Shorts: a good gate passes nearly all of them.",
    '',
    '| | Judged | Held (false alarms) |',
    '| --- | --- | --- |',
    `| Hits (most views) | ${judged.hit} | ${held.hit} (${share(held.hit, judged.hit)}) |`,
    `| Flops (fewest views) | ${judged.flop} | ${held.flop} (${share(held.flop, judged.flop)}) |`,
    '',
    '| Failure reported | Shorts |',
    '| --- | --- |',
    ...FAILURES.map((kind) => `| ${kind} | ${score.failures[kind]} |`),
    '',
  ].join('\n');
}
