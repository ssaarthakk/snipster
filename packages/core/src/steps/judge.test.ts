import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { ShortsSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeJson } from '../json-file.ts';
import type { Row } from '../test-transcript.ts';
import { judgeStep } from './judge.ts';
import { fakeClaude, jobWithAnalysis, stepContext } from './test-job.ts';

// 20 sentences of 10 s with 5 words each: word i spans [2 i, 2 i + 2].
const rows: Row[] = Array.from({ length: 20 }, (_, i) => [
  i * 10,
  i * 10 + 10,
  'SPEAKER_00',
  `a${i} b${i} c${i} d${i} e${i}.`,
]);

const OPUS = { model: 'opus', effort: 'high' } as const;
const OPTIONS = { llm: OPUS, maxPosts: 4, heal: null };

// The gate's answer: no failures, or one ending failure.
const answer = (clean: boolean) => ({
  failures: clean ? [] : [{ kind: 'ending', detail: 'stops mid-sentence' }],
  summary: 's',
});

let jobDir = '';
beforeEach(async () => {
  jobDir = await jobWithAnalysis(rows);
  await mkdir(join(jobDir, 'shorts', 'review', '01'), { recursive: true });
  await mkdir(join(jobDir, 'shorts', 'review', '02'), { recursive: true });
  for (const nn of ['01', '02']) {
    await writeJson(join(jobDir, 'shorts', `${nn}.intent.json`), {
      hook: { from: 12, to: 12 },
      segments: [{ from: 5, to: 9 }],
      hookText: 'Wait for it',
      skip: null,
      keepPauses: [],
      meta: { title: `Short ${nn}`, description: 'd', hashtags: [] },
      thumbnailWord: 6,
      why: 'SECRET DESIGN REASON',
    });
  }
  const entry = (nn: string) => ({ nn, candidateId: 'c', error: null, durationS: 20 });
  await writeJson(join(jobDir, 'shorts', 'reviewed.json'), {
    shorts: [
      { ...entry('01'), review: { rounds: 1, issues: ['SECRET REVIEW NOTE'] } },
      entry('02'),
      { ...entry('03'), error: 'dropped in review: broken' },
    ],
  });
});
afterEach(async () => {
  await rm(jobDir, { recursive: true, force: true });
});

describe('judgeStep', () => {
  it('scores each finished Short and writes the verdicts', async () => {
    const { run } = fakeClaude([answer(true), answer(false)]);
    await judgeStep(stepContext(run), OPTIONS).run(jobDir);
    const text = await readFile(join(jobDir, 'shorts', 'judged.json'), 'utf8');
    const judged = ShortsSchema.parse(JSON.parse(text)).shorts;
    expect(judged.map((s) => s.judge?.verdict ?? null)).toEqual(['post', 'hold', null]);
  });

  it('does hold a Short the judge cleared when its moment carries a flag', async () => {
    const reviewed = join(jobDir, 'shorts', 'reviewed.json');
    const { shorts } = ShortsSchema.parse(JSON.parse(await readFile(reviewed, 'utf8')));
    const [first, ...rest] = shorts;
    await writeJson(reviewed, {
      shorts: [{ ...first, flags: ['Graded weak: no payoff'] }, ...rest],
    });
    const { run, prompts } = fakeClaude([answer(true), answer(true)]);
    await judgeStep(stepContext(run), OPTIONS).run(jobDir);
    const text = await readFile(join(jobDir, 'shorts', 'judged.json'), 'utf8');
    const [held, cleared] = ShortsSchema.parse(JSON.parse(text)).shorts;
    expect(held?.judge).toMatchObject({
      verdict: 'hold',
      failures: [{ kind: 'moment', detail: 'Graded weak: no payoff' }],
    });
    expect(cleared?.judge?.verdict).toBe('post');
    expect(prompts).toHaveLength(2);
  });

  it('posts at most as many Shorts per video as the settings allow', async () => {
    const { run } = fakeClaude([answer(true), answer(true)]);
    await judgeStep(stepContext(run), { llm: OPUS, maxPosts: 1, heal: null }).run(jobDir);
    const text = await readFile(join(jobDir, 'shorts', 'judged.json'), 'utf8');
    const judged = ShortsSchema.parse(JSON.parse(text)).shorts;
    expect(judged.map((s) => s.judge?.verdict ?? null)).toEqual(['post', 'hold', null]);
  });

  it('shows the words in playing order but never the design or review reasoning', async () => {
    const { run, prompts } = fakeClaude([answer(true), answer(true)]);
    await judgeStep(stepContext(run), OPTIONS).run(jobDir);
    expect(prompts[0]).toContain('c2\na1 b1 c1 d1 e1.');
    expect(prompts[0]).not.toContain('SECRET');
  });
});

describe('judgeStep with ticks (17a)', () => {
  it('does write "(no speech)" for a wordless range', async () => {
    const quietDir = await jobWithAnalysis([...rows, [200, 203, '', '']]);
    try {
      await mkdir(join(quietDir, 'shorts', 'review', '01'), { recursive: true });
      await writeJson(join(quietDir, 'shorts', '01.intent.json'), {
        hook: { from: 100, to: 102 },
        segments: [{ from: 5, to: 9 }],
        hookText: null,
        skip: null,
        keepPauses: [],
        meta: { title: 'Short 01', description: 'd', hashtags: [] },
        thumbnailWord: 6,
        why: '',
      });
      await writeJson(join(quietDir, 'shorts', 'reviewed.json'), {
        shorts: [{ nn: '01', candidateId: 'c', error: null, durationS: 20 }],
      });
      const { run, prompts } = fakeClaude([answer(true)]);
      await judgeStep(stepContext(run), OPTIONS).run(quietDir);
      expect(prompts[0]).toContain('(no speech)\na1 b1 c1 d1 e1.');
    } finally {
      await rm(quietDir, { recursive: true, force: true });
    }
  });
});
