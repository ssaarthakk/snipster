import { describe, expect, it } from 'vitest';
import { StyleError } from '../errors.ts';
import { fakeClaude } from '../steps/test-job.ts';
import { type AnalyzedReference, buildProfile } from './profile.ts';

const analyzed = (count: number): AnalyzedReference[] =>
  Array.from({ length: count }, (_, i) => ({
    reference: {
      url: `https://www.youtube.com/shorts/s${i}`,
      channel: i % 2 ? 'Kai Cenat Live' : 'CaseOh',
      title: `Short ${i}`,
      views: 1_000_000 * (i + 1),
    },
    transcript: `words of short ${i}`,
    measures: { lengthS: 20 + i, cutsPer10s: 2, wordsPerSecond: 3, firstWordS: 0.1, pauseS: 0.4 },
  }));

const pattern = (name: string) => ({ pattern: name, example: `"${name}"` });
const answer = (examples: number[]) => ({
  momentTypes: ['rage', 'chat', 'food'],
  hookPatterns: ['scream', 'question', 'claim'].map(pattern),
  titlePatterns: ['name + verb', 'emoji', 'question'].map(pattern),
  notes: 'Short and loud.',
  examples: examples.map((reference) => ({ reference, why: `because ${reference}` })),
});

describe('buildProfile', () => {
  it('combines Claude’s reading with the measured spread and the example transcripts', async () => {
    const { run, prompts } = fakeClaude([answer([1, 4, 7])]);
    const profile = await buildProfile('streamers', analyzed(12), run);
    expect(prompts[0]).toContain('[2] Kai Cenat Live · 2M views · 21 s · 2 cuts per 10 s');
    expect(profile.stats.lengthS.median).toBe(25.5);
    expect(profile.examples.map((e) => [e.title, e.transcript, e.why])).toEqual([
      ['Short 0', 'words of short 0', 'because 1'],
      ['Short 3', 'words of short 3', 'because 4'],
      ['Short 6', 'words of short 6', 'because 7'],
    ]);
  });

  it('asks again when an example is not one of the references', async () => {
    const { run, prompts } = fakeClaude([answer([1, 4, 13]), answer([1, 4, 12])]);
    const profile = await buildProfile('streamers', analyzed(12), run);
    expect(prompts).toHaveLength(2);
    expect(profile.examples.at(-1)?.title).toBe('Short 11');
  });

  it('refuses to describe a niche from fewer than 10 Shorts', async () => {
    const { run, prompts } = fakeClaude([]);
    await expect(buildProfile('streamers', analyzed(9), run)).rejects.toThrow(StyleError);
    expect(prompts).toHaveLength(0);
  });
});
