import type { StyleProfile } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { fakeClaude } from '../steps/test-job.ts';
import { type LearnShort, learnStyle } from './learn.ts';

const spread = (median: number) => ({ p25: median - 1, median, p75: median + 1 });
const pattern = (name: string) => ({ pattern: name, example: `"${name}"` });

const current: StyleProfile = {
  niche: 'streamers',
  builtAt: '2026-10-01T00:00:00.000Z',
  references: [],
  stats: {
    lengthS: spread(28),
    cutsPer10s: spread(3),
    wordsPerSecond: spread(3),
    firstWordS: spread(0.2),
    pauseS: spread(0.4),
  },
  momentTypes: ['old moment'],
  hookPatterns: [pattern('old hook')],
  titlePatterns: [pattern('old title')],
  notes: 'Old notes.',
  examples: [],
};

// 4 winners (w0..w3) and 2 losers (l0, l1).
const shorts: LearnShort[] = [
  ...[0, 1, 2, 3].map((i) => short(`w${i}`, 'winner', 90 - i)),
  ...[0, 1].map((i) => short(`l${i}`, 'loser', 30 - i)),
];

function short(id: string, label: LearnShort['label'], avgViewPct: number): LearnShort {
  return {
    label,
    url: `https://www.youtube.com/shorts/${id}`,
    title: `Title ${id}`,
    creator: 'CaseOh',
    hookText: `hook ${id}`,
    transcript: `words of ${id}`,
    lengthS: 25,
    why: `designed because ${id}`,
    stats: {
      views: 1000,
      engagedViews: 800,
      avgViewPct,
      avgViewS: 20,
      likes: 50,
      subsGained: 2,
      final: true,
      capturedAt: '2026-10-15T00:00:00.000Z',
    },
  };
}

const answer = (examples: number[]) => ({
  momentTypes: ['rage', 'chat', 'food'],
  hookPatterns: ['scream', 'question', 'claim'].map(pattern),
  titlePatterns: ['name + verb', 'emoji', 'question'].map(pattern),
  notes: 'New notes from your own Shorts.',
  examples: examples.map((reference) => ({ reference, why: `because ${reference}` })),
});

describe('learnStyle', () => {
  it('rewrites the patterns from your winners and losers and keeps the measured pacing', async () => {
    const { run, prompts } = fakeClaude([answer([1, 2, 4])]);
    const learned = await learnStyle(current, shorts, run);
    expect(prompts[0]).toContain('old hook');
    expect(prompts[0]).toContain('[1] WINNER · CaseOh · 90% average view');
    expect(prompts[0]).toContain('[5] LOSER');
    expect(prompts[0]).toContain('designed because l1');
    expect(learned.notes).toBe('New notes from your own Shorts.');
    expect(learned.stats).toEqual(current.stats);
    expect(learned.examples.map((e) => [e.url, e.views, e.transcript, e.why])).toEqual([
      ['https://www.youtube.com/shorts/w0', 1000, 'words of w0', 'because 1'],
      ['https://www.youtube.com/shorts/w1', 1000, 'words of w1', 'because 2'],
      ['https://www.youtube.com/shorts/w3', 1000, 'words of w3', 'because 4'],
    ]);
  });

  it('asks again when an example is one of the losers', async () => {
    const { run, prompts } = fakeClaude([answer([1, 2, 5]), answer([1, 2, 3])]);
    const learned = await learnStyle(current, shorts, run);
    expect(prompts).toHaveLength(2);
    expect(learned.examples.at(-1)?.title).toBe('Title w2');
  });
});
