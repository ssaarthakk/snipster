import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { EdlIntentSchema, type GRADES, type MOMENT_KINDS, ShortsSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeJson } from '../json-file.ts';
import { type Row, transcriptOf } from '../test-transcript.ts';
import { designStep, designWindows, intentFile } from './design.ts';
import { fakeClaude, jobWithAnalysis, stepContext, testProfile } from './test-job.ts';

// The recorded design is a narrated single.
const AS_RECORDED = { roll: () => ({ format: 'single' as const, narrated: true }) };

// 60 sentences of 10 s with 5 words each: word i spans [2 i, 2 i + 2].
const rows: Row[] = Array.from({ length: 60 }, (_, i) => [
  i * 10,
  i * 10 + 10,
  'SPEAKER_00',
  `a${i} b${i} c${i} d${i} e${i}.`,
]);

const merged = (id: string, from: number, to: number) => ({
  id,
  ranges: [{ from, to }],
  spans: [{ start: from * 10, end: to * 10 + 10 }],
  durationS: (to - from + 1) * 10,
  score: 70,
  lenses: ['story' as const],
  hook: `hook ${id}`,
  payoff: `payoff ${id}`,
  reasons: [`story: ${id}`],
});

// Words 250–264 (around c01, ending a sentence) = 30 s; a hook of words 120–121 = 4 s would be too long, word 120
// alone is 2 s.
const intent = (
  segments = [{ from: 250, to: 264 }],
  hook: { from: number; to: number } | null = null,
) => ({
  hook,
  segments,
  hookOptions: ['Watch this funny moment', 'Nobody saw this coming', 'He robbed 3 banks?'],
  format: 'single' as const,
  freezeAt: null,
  hookText: null,
  skip: null as string | null,
  keepPauses: [],
  meta: { title: 'The twist', description: 'A twist.', hashtags: ['#shorts'] },
  thumbnailWord: 255,
  narration: [{ at: 'start' as const, text: 'Nobody saw this one coming.' }],
  why: 'Strong hook.',
});

type Graded = [string, (typeof GRADES)[number], (typeof MOMENT_KINDS)[number]];
const writeGrades = (...grades: Graded[]) =>
  writeJson(join(jobDir, 'grades.json'), {
    grades: grades.map(([id, grade, kind]) => ({ id, grade, kind, reason: `${grade} ${kind}` })),
  });

let jobDir = '';
beforeEach(async () => {
  jobDir = await jobWithAnalysis(rows);
  await writeJson(join(jobDir, 'merged.json'), {
    candidates: [merged('c01', 50, 52), merged('c02', 20, 22)],
  });
  // c02 ranked first: Shorts are numbered by rank.
  await writeJson(join(jobDir, 'ranking.json'), {
    order: [
      { id: 'c02', points: 2 },
      { id: 'c01', points: 1 },
    ],
    rounds: [],
  });
  await mkdir(join(jobDir, 'candidates'));
  await writeJson(join(jobDir, 'candidates', 'story.json'), { speakers: [], candidates: [] });
  await writeGrades(['c01', 'strong', 'talk'], ['c02', 'strong', 'talk']);
});
afterEach(async () => {
  await rm(jobDir, { recursive: true, force: true });
});

const readShorts = async () =>
  ShortsSchema.parse(JSON.parse(await readFile(join(jobDir, 'shorts', 'index.json'), 'utf8')));

describe('designWindows', () => {
  it('gives the stretch of the source each designed Short may use (its sentences ±30)', async () => {
    const { run } = fakeClaude([intent([{ from: 100, to: 114 }]), intent()]);
    await designStep(stepContext(run), AS_RECORDED).run(jobDir);
    // c02 (sentences 20–22) may use sentences 0–52; c01 (50–52) sentences 20–59.
    expect(await designWindows(jobDir)).toEqual([
      { start: 0, end: 530 },
      { start: 200, end: 600 },
    ]);
  });
});

describe('designStep', () => {
  it('writes an intent per top-ranked moment, numbered by rank', async () => {
    const { run, prompts } = fakeClaude([intent([{ from: 100, to: 114 }]), intent()]);
    await designStep(stepContext(run), AS_RECORDED).run(jobDir);
    expect((await readShorts()).shorts.map((s) => [s.nn, s.candidateId, s.error])).toEqual([
      ['01', 'c02', null],
      ['02', 'c01', null],
    ]);
    const saved = EdlIntentSchema.parse(
      JSON.parse(await readFile(join(jobDir, intentFile('02')), 'utf8')),
    );
    // The scorer's pick: short, a number, a question.
    expect(saved.hookText).toBe('He robbed 3 banks?');
    expect(prompts[0]).toContain('Hook idea: hook c02');
  });

  it('shows Claude every word with its index', async () => {
    const { run, prompts } = fakeClaude([intent([{ from: 100, to: 114 }]), intent()]);
    await designStep(stepContext(run), AS_RECORDED).run(jobDir);
    expect(prompts[0]).toContain('a20{100} b20{101}');
  });

  it('asks again when the hook is longer than 3.5 s', async () => {
    const { run, prompts } = fakeClaude([
      intent([{ from: 100, to: 114 }], { from: 120, to: 121 }),
      intent([{ from: 100, to: 114 }], { from: 120, to: 120 }),
      intent(),
    ]);
    await designStep(stepContext(run), AS_RECORDED).run(jobDir);
    expect(prompts[1]).toContain('keep it ≤ 3.5 s');
    expect((await readShorts()).shorts.every((s) => s.error === null)).toBe(true);
  });

  it('asks again when the body repeats the hook', async () => {
    const { run, prompts } = fakeClaude([
      intent([{ from: 100, to: 114 }], { from: 105, to: 105 }),
      intent([{ from: 100, to: 114 }], { from: 120, to: 120 }),
      intent(),
    ]);
    await designStep(stepContext(run), AS_RECORDED).run(jobDir);
    expect(prompts[1]).toContain('the hook plays once');
  });

  it('keeps going when one Short cannot be designed', async () => {
    const tooShort = intent([{ from: 100, to: 102 }]);
    const { run } = fakeClaude([tooShort, tooShort, intent()]);
    await designStep(stepContext(run), AS_RECORDED).run(jobDir);
    const [first, second] = (await readShorts()).shorts;
    expect(first?.error).toContain('keep them between 15 and 60 s');
    expect(second?.error).toBeNull();
  });

  it('fails the step when Claude cannot be reached, so a rerun designs the Shorts again', async () => {
    const { run } = fakeClaude([intent([{ from: 100, to: 114 }])]);
    let calls = 0;
    const flaky: typeof run = async (command, args, options) => {
      calls += 1;
      return calls === 2
        ? { code: 1, stdout: '', stderr: 'connection reset' }
        : run(command, args, options);
    };
    await expect(designStep(stepContext(flaky), AS_RECORDED).run(jobDir)).rejects.toThrow(
      'connection reset',
    );
  });

  it('makes no Short when Claude says the moment is not Shorts material', async () => {
    // A declined moment does not need a valid edit (these words would be far too short).
    const declined = { ...intent([{ from: 100, to: 101 }]), skip: 'Only reads a game menu aloud.' };
    const { run, prompts } = fakeClaude([declined, intent()]);
    await designStep(stepContext(run), AS_RECORDED).run(jobDir);
    const [first, second] = (await readShorts()).shorts;
    expect(first?.error).toBe('skipped: Only reads a game menu aloud.');
    expect(second?.error).toBeNull();
    expect(prompts).toHaveLength(2);
  });
});

describe('designStep settings', () => {
  it('makes as many Shorts as the settings ask for', async () => {
    const { run } = fakeClaude([intent([{ from: 100, to: 114 }])]);
    await designStep(stepContext(run), { ...AS_RECORDED, top: 1 }).run(jobDir);
    expect((await readShorts()).shorts.map((s) => s.candidateId)).toEqual(['c02']);
  });

  it('does show Claude the channel’s latest narration openers (16h)', async () => {
    const { run, prompts } = fakeClaude([intent([{ from: 100, to: 114 }])]);
    await designStep(stepContext(run), {
      ...AS_RECORDED,
      top: 1,
      openers: ['Bro really thought'],
    }).run(jobDir);
    expect(prompts[0]).toContain('posted lately (start yours differently):\n- Bro really thought');
  });
});

describe('designStep grades', () => {
  const designed = async (answers: unknown[]) => {
    const claude = fakeClaude(answers);
    await designStep(stepContext(claude.run), AS_RECORDED).run(jobDir);
    return { ids: (await readShorts()).shorts.map((s) => s.candidateId), prompts: claude.prompts };
  };

  it('designs only the moments graded strong, in ranking order', async () => {
    await writeGrades(['c01', 'strong', 'chaos'], ['c02', 'maybe', 'talk']);
    expect((await designed([intent()])).ids).toEqual(['c01']);
  });

  it('makes no Short when no moment is graded strong', async () => {
    await writeGrades(['c01', 'weak', 'talk'], ['c02', 'maybe', 'rp']);
    expect(await designed([])).toEqual({ ids: [], prompts: [] });
  });

  it('counts a moment the grades left out as weak', async () => {
    await writeGrades(['c01', 'strong', 'chaos']);
    expect((await designed([intent()])).ids).toEqual(['c01']);
  });

  it('gives Claude the length its kind of moment aims for', async () => {
    await writeGrades(['c01', 'strong', 'chaos'], ['c02', 'strong', 'rp']);
    const { prompts } = await designed([intent([{ from: 100, to: 114 }]), intent()]);
    expect(prompts[0]).toContain('Kind: rp (aim for 30–45 s)');
    expect(prompts[1]).toContain('Kind: chaos (aim for 12–30 s)');
  });
});

describe('designStep for a live cut', () => {
  const LIVE = { ...AS_RECORDED, live: { spikeS: 94, ratio: 6.2, channel: 'Kai Cenat' } };

  it('does design the best-ranked moment, flagged with its grade, when none is strong', async () => {
    await writeGrades(['c01', 'weak', 'talk'], ['c02', 'weak', 'rp']);
    const { run } = fakeClaude([intent([{ from: 100, to: 114 }])]);
    await designStep(stepContext(run), LIVE).run(jobDir);
    expect((await readShorts()).shorts).toMatchObject([
      { candidateId: 'c02', error: null, flags: ['Graded weak: weak rp'] },
    ]);
  });

  it('does tell Claude what a live cut is, and that its Short is always made', async () => {
    await writeGrades(['c02', 'strong', 'talk']);
    const { run, prompts } = fakeClaude([intent([{ from: 100, to: 114 }])]);
    await designStep(stepContext(run), LIVE).run(jobDir);
    expect(prompts[0]).toContain('recorded from Kai Cenat’s live stream');
    expect(prompts[0]).toContain('6.2 times faster than usual, about 1:34 into the cut');
    expect(prompts[0]).toContain('`skip` must be null here');
  });

  it('does ask again when Claude declines the moment', async () => {
    await writeGrades(['c02', 'maybe', 'talk']);
    const declined = { ...intent([{ from: 100, to: 114 }]), skip: 'Only reads a menu aloud.' };
    const { run, prompts } = fakeClaude([declined, intent([{ from: 100, to: 114 }])]);
    await designStep(stepContext(run), LIVE).run(jobDir);
    expect(prompts[1]).toContain('set skip to null');
    expect((await readShorts()).shorts[0]?.error).toBeNull();
  });
});

describe('designStep with a niche style profile', () => {
  it('shows Claude the niche style and its example Shorts', async () => {
    const { run, prompts } = fakeClaude([intent([{ from: 100, to: 114 }]), intent()]);
    await designStep(stepContext(run), { style: testProfile() }).run(jobDir);
    expect(prompts[0]).toContain('aim for 20–30 s');
    expect(prompts[0]).toContain('creator name + reaction (e.g. "CaseOh Lost It 😭")');
    expect(prompts[0]).toContain('Why it works: Instant scream.\nno way no way');
  });

  it('keeps the niche length within the design rules', async () => {
    const long = testProfile();
    const profile = {
      ...long,
      stats: { ...long.stats, lengthS: { p25: 18, median: 29, p75: 82 } },
    };
    const { run, prompts } = fakeClaude([intent([{ from: 100, to: 114 }]), intent()]);
    await designStep(stepContext(run), { style: profile }).run(jobDir);
    expect(prompts[0]).toContain('aim for 18–45 s (median 29 s)');
  });

  it('shows no style block without a profile', async () => {
    const { run, prompts } = fakeClaude([intent([{ from: 100, to: 114 }]), intent()]);
    await designStep(stepContext(run), AS_RECORDED).run(jobDir);
    expect(prompts[0]).not.toContain("This channel's style");
  });

  it('designs again when the profile changes', () => {
    const params = (notes: string) =>
      designStep(stepContext(fakeClaude([]).run), { style: testProfile(notes) }).params;
    expect(params('Short and loud.')).not.toEqual(params('Long stories.'));
  });
});

describe('designStep for a moment without speech (17c)', () => {
  // Sentences 50–52 (c01) are silent: thirty 1 s ticks, words 250–279.
  const quiet: Row[] = rows.map((row, i) => (i >= 50 && i <= 52 ? [row[0], row[1], '', ''] : row));
  const ticksOnly = { ...intent([{ from: 250, to: 269 }]), hookOptions: [] };

  it('does design a tick-only moment end to end, asking for hook text', async () => {
    await writeJson(join(jobDir, 'transcript.json'), transcriptOf(quiet));
    await writeGrades(['c01', 'strong', 'chaos']);
    const { run, prompts } = fakeClaude([ticksOnly, intent([{ from: 250, to: 269 }])]);
    await designStep(stepContext(run), AS_RECORDED).run(jobDir);
    expect(prompts[0]).toContain('no speech·{250–259}');
    expect(prompts[1]).toContain('a Short with little speech needs hookOptions');
    expect((await readShorts()).shorts.map((s) => s.error)).toEqual([null]);
    const saved = EdlIntentSchema.parse(
      JSON.parse(await readFile(join(jobDir, intentFile('01')), 'utf8')),
    );
    expect(saved.segments).toEqual([{ from: 250, to: 269 }]);
  });
});
