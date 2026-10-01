// `pnpm snip benchmark <niche>`: scores the judge against real audiences. For each clip channel in
// styles/<niche>.json, its most- and least-viewed settled Shorts are judged blind, and the report
// says how often the judge prefers the one that got more views (Phase 5 plan amendment).
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BENCHMARK_FILE,
  type BenchmarkResult,
  benchmarkJudgeStep,
  formatBenchmark,
  pickBenchmark,
  readJson,
  scoreBenchmark,
} from '@snipster/core';
import { JudgementSchema, NicheSchema, type Reference } from '@snipster/shared';
import { evalDir } from './eval-files.ts';
import { print, stepContext } from './job-console.ts';
import { channelListings, runReference } from './style.ts';

const PER_SIDE = 4;

async function judged(reference: Reference, side: BenchmarkResult['side']) {
  const { jobDir, status } = await runReference(reference, [
    benchmarkJudgeStep(stepContext, reference),
  ]);
  if (status === 'waiting_for_quota') {
    throw new Error('Claude usage limit reached: rerun later; finished Shorts are cached.');
  }
  if (status !== 'done') {
    return null;
  }
  const judgement = await readJson(join(jobDir, BENCHMARK_FILE), JudgementSchema);
  return { side, reference, judgement };
}

export async function runBenchmark(): Promise<number> {
  const niche = NicheSchema.safeParse(process.argv[3]);
  if (!niche.success) {
    print('usage: pnpm snip benchmark <niche>   (uses the channels in styles/<niche>.json)');
    return 1;
  }
  const picked = (await channelListings(niche.data)).flatMap((listing) => {
    const { hits, flops } = pickBenchmark(listing, PER_SIDE);
    return [
      ...hits.map((r) => ({ side: 'hit' as const, r })),
      ...flops.map((r) => ({ side: 'flop' as const, r })),
    ];
  });
  const results: BenchmarkResult[] = [];
  for (const [i, { side, r }] of picked.entries()) {
    print(`\n== ${i + 1}/${picked.length} ${side}: ${r.channel}: ${r.title} (${r.views} views)`);
    const result = await judged(r, side);
    if (result) {
      results.push(result);
    }
  }
  const stamp = new Date().toISOString().slice(0, 16).replace(':', '');
  const report = formatBenchmark(niche.data, stamp.replace('T', ' '), scoreBenchmark(results));
  await mkdir(join(evalDir, 'benchmarks'), { recursive: true });
  const path = join(evalDir, 'benchmarks', `${niche.data}-${stamp}.md`);
  await writeFile(path, report);
  print(`\n${report}\nReport: ${path}`);
  return 0;
}
