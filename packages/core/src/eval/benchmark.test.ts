import type { Failure } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { judgementOf } from '../review/verdict.ts';
import { type BenchmarkResult, formatBenchmark, scoreBenchmark } from './benchmark.ts';

const result = (side: 'hit' | 'flop', ...kinds: Failure[]): BenchmarkResult => ({
  side,
  reference: { url: 'u', channel: 'c', title: 't', views: 0 },
  judgement: judgementOf({
    failures: kinds.map((kind) => ({ kind, detail: 'd' })),
    summary: '',
  }),
});

describe('scoreBenchmark', () => {
  const score = scoreBenchmark([
    result('hit'),
    result('hit', 'context'),
    result('flop', 'ending', 'context'),
    result('flop'),
  ]);

  it('counts how many real Shorts the gate would hold', () => {
    expect(score.judged).toEqual({ hit: 2, flop: 2 });
    expect(score.held).toEqual({ hit: 1, flop: 1 });
  });

  it('counts the failure kinds it reported', () => {
    expect(score.failures).toMatchObject({ context: 2, ending: 1, framing: 0 });
  });

  it('reports the false-alarm rate', () => {
    expect(formatBenchmark('streamers', '2026-10-01', score)).toContain(
      '| Hits (most views) | 2 | 1 (50%) |',
    );
  });
});
