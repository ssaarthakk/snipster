import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { MergedSchema, RankingSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fingerprint, type Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';
import { promptText } from '../llm/prompts.ts';
import type { Pairing } from '../moments/tournament.ts';
import type { Row } from '../test-transcript.ts';
import { discoverStep, mergeStep } from './discover.ts';
import { judgeRound, rankStep } from './rank.ts';
import { fakeClaude, jobWithAnalysis, stepContext, testProfile } from './test-job.ts';

// 30 sentences of 10 s: candidates of 2–4 sentences are valid clips.
const rows: Row[] = Array.from({ length: 30 }, (_, i) => [
  i * 10,
  i * 10 + 10,
  'SPEAKER_00',
  `s${i}`,
]);

const candidate = (from: number, to: number, score: number) => ({
  ranges: [{ from, to }],
  score,
  hook: 'h',
  payoff: 'p',
  needsContext: false,
  why: `${from}-${to}`,
});

const ctx = stepContext;

let jobDir = '';
beforeEach(async () => {
  jobDir = await jobWithAnalysis(rows);
});
afterEach(async () => {
  await rm(jobDir, { recursive: true, force: true });
});

const runAll = async (steps: Step[]) => {
  for (const step of steps) {
    await step.run(jobDir);
  }
};

describe('discover → merge → rank', () => {
  it('ranks the merged candidates of all three passes', async () => {
    const { run } = fakeClaude([
      {
        speakers: [{ id: 'SPEAKER_00', name: 'Sam' }],
        candidates: [candidate(0, 2, 70), candidate(10, 12, 60)],
      },
      { speakers: [], candidates: [candidate(0, 2, 80), candidate(20, 22, 50)] },
      { speakers: [], candidates: [candidate(15, 17, 40)] },
    ]);
    await runAll([
      discoverStep('story', ctx(run)),
      discoverStep('emotion', ctx(run)),
      discoverStep('shorts', ctx(run)),
      mergeStep(),
      rankStep(ctx(run)),
    ]);
    const merged = MergedSchema.parse(
      JSON.parse(await readFile(join(jobDir, 'merged.json'), 'utf8')),
    );
    expect(merged.candidates.map((c) => c.id)).toEqual(['c01', 'c02', 'c03', 'c04']);
    const ranking = RankingSchema.parse(
      JSON.parse(await readFile(join(jobDir, 'ranking.json'), 'utf8')),
    );
    expect(ranking.order[0]?.id).toBe('c01');
    expect(ranking.rounds).toHaveLength(3);
  });

  it('shows ranking prompts with speaker names from the story pass', async () => {
    const { run, prompts } = fakeClaude([
      { speakers: [{ id: 'SPEAKER_00', name: 'Sam' }], candidates: [candidate(0, 2, 70)] },
      { speakers: [], candidates: [candidate(10, 12, 60)] },
      { speakers: [], candidates: [] },
    ]);
    await runAll([
      discoverStep('story', ctx(run)),
      discoverStep('emotion', ctx(run)),
      discoverStep('shorts', ctx(run)),
      mergeStep(),
      rankStep(ctx(run)),
    ]);
    expect(prompts.at(-1)).toContain('Sam (SPEAKER_00): s0');
  });

  it('asks again when a sentence index is past the end of the transcript', async () => {
    const { run, prompts } = fakeClaude([
      { speakers: [], candidates: [candidate(28, 31, 70)] },
      { speakers: [], candidates: [candidate(27, 29, 70)] },
    ]);
    await discoverStep('emotion', ctx(run)).run(jobDir);
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain('did not match the required schema');
  });

  it('does not throw on a speechless job: its silence has indices', async () => {
    const quiet = await jobWithAnalysis([
      [0, 10, '', ''],
      [10, 20, '', ''],
    ]);
    const { run, prompts } = fakeClaude([{ speakers: [], candidates: [candidate(0, 1, 60)] }]);
    await discoverStep('emotion', ctx(run)).run(quiet);
    expect(prompts[0]).toContain('[1] (0:10–0:20) no speech');
    await rm(quiet, { recursive: true, force: true });
  });
});

describe('rank', () => {
  it('does re-run when the look saw something new', async () => {
    await writeJson(join(jobDir, 'merged.json'), { candidates: [] });
    await mkdir(join(jobDir, 'candidates'));
    await writeJson(join(jobDir, 'candidates', 'story.json'), { speakers: [], candidates: [] });
    await writeJson(join(jobDir, 'looks.json'), { looks: [] });
    const step = rankStep(ctx(fakeClaude([]).run));
    const before = await fingerprint(jobDir, step);
    const look = { id: 'c01', sentence: 1, seen: 'A crash.', visible: true, payoffAt: null };
    await writeJson(join(jobDir, 'looks.json'), { looks: [look] });
    expect(await fingerprint(jobDir, step)).not.toBe(before);
  });
});

describe('judgeRound', () => {
  const round = {
    pairs: [
      { a: 'c2', b: 'c1' },
      { a: 'c3', b: 'c4' },
    ],
    bye: null,
  };

  it('re-asks only close pairs, in reverse order, and ties a flipped answer', async () => {
    const asked: Pairing[][] = [];
    const answers = [
      [
        { winner: 'A' as const, close: true, reason: 'close' },
        { winner: 'B' as const, close: false, reason: 'clear' },
      ],
      [{ winner: 'A' as const, close: false, reason: 'flipped' }],
    ];
    const matches = await judgeRound(async (pairs) => {
      asked.push([...pairs]);
      return answers.shift() ?? [];
    }, round);
    expect(asked[1]).toEqual([{ a: 'c1', b: 'c2' }]);
    expect(matches).toEqual([
      { a: 'c2', b: 'c1', winner: null, reason: 'close' },
      { a: 'c3', b: 'c4', winner: 'c4', reason: 'clear' },
    ]);
  });
});

describe('discover cache key', () => {
  it('holds only the prompt templates that pass uses, so editing another pass does not re-run it', () => {
    const { params } = discoverStep('emotion', ctx(fakeClaude([]).run));
    const uses = (name: string) => ({ prompts: expect.arrayContaining([promptText(name)]) });
    expect(params).toMatchObject(uses('lens-emotion'));
    expect(params).toMatchObject(uses('speakers-skip'));
    expect(params).not.toMatchObject(uses('speakers-name'));
    expect(params).not.toMatchObject(uses('lens-story'));
  });
});

describe('discovery settings', () => {
  const sonnet = { model: 'sonnet', effort: 'medium' as const };

  it('asks Claude with the model the settings name', async () => {
    const { run, models } = fakeClaude([{ speakers: [], candidates: [] }]);
    await discoverStep('emotion', ctx(run), null, { llm: sonnet }).run(jobDir);
    expect(models).toEqual(['sonnet']);
  });

  it('runs a pass again when its model changes', () => {
    const { run } = fakeClaude([]);
    expect(discoverStep('emotion', ctx(run), null, { llm: sonnet }).params).not.toEqual(
      discoverStep('emotion', ctx(run)).params,
    );
  });
});

describe('discovery with a niche style profile', () => {
  it('turns the shorts pass into a lens for what goes viral in the niche', async () => {
    const { run, prompts } = fakeClaude([{ speakers: [], candidates: [] }]);
    await discoverStep('shorts', ctx(run), testProfile()).run(jobDir);
    expect(prompts[0]).toContain('- rages after a close loss');
    expect(prompts[0]).not.toContain(promptText('lens-shorts'));
  });

  it('leaves the story and emotion passes as they are', () => {
    const { params: plain } = discoverStep('story', ctx(fakeClaude([]).run));
    const { params: styled } = discoverStep('story', ctx(fakeClaude([]).run), testProfile());
    expect(styled).toEqual(plain);
  });
});

describe('discovery on a long stream', () => {
  it('asks once per ~2 h part and combines the answers', async () => {
    const hours = Array.from(
      { length: 300 },
      (_, i): Row => [i * 60, i * 60 + 60, 'SPEAKER_00', `m${i}`],
    );
    const longJob = await jobWithAnalysis(hours);
    const answer = (from: number) => ({
      speakers: [{ id: 'SPEAKER_00', name: 'Sam' }],
      candidates: [candidate(from, from, 50)],
    });
    const { run, prompts } = fakeClaude([answer(5), answer(150), answer(250)]);
    await discoverStep('story', ctx(run)).run(longJob);
    const saved = JSON.parse(await readFile(join(longJob, 'candidates', 'story.json'), 'utf8'));
    expect(prompts).toHaveLength(3);
    expect(prompts[1]).toContain('sentences 110–229, part 2 of 3');
    expect(saved.candidates).toHaveLength(3);
    expect(saved.speakers).toEqual([{ id: 'SPEAKER_00', name: 'Sam' }]);
    await rm(longJob, { recursive: true, force: true });
  });
});
