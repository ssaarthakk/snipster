import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { LooksSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeJson } from '../json-file.ts';
import type { Runner } from '../proc.ts';
import type { Row } from '../test-transcript.ts';
import { lookStep } from './look.ts';
import { fakeClaude, jobWithAnalysis, stepContext } from './test-job.ts';

// 24 sentences of 10 s: even ones spoken ("line N.", 2 words), odd ones silent (10 ticks of 1 s).
// Sentence 2m starts at word 12m; sentence 2m+1 has ticks 12m+2 to 12m+11.
const rows: Row[] = Array.from({ length: 24 }, (_, i) =>
  i % 2 ? [i * 10, i * 10 + 10, '', ''] : [i * 10, i * 10 + 10, 'SPEAKER_00', `line ${i}.`],
);

const merged = (id: string, from: number, to: number, score = 70) => ({
  id,
  ranges: [{ from, to }],
  spans: [{ start: from * 10, end: to * 10 + 10 }],
  durationS: (to - from + 1) * 10,
  score,
  lenses: ['story' as const],
  hook: 'h',
  payoff: 'p',
  reasons: [],
});

const answer = (payoffTile: number | null = null) => ({
  seen: 'A car hits a wall and flips.',
  visible: true,
  payoffTile,
});

// Claude from a queue; ffmpeg succeeds without output.
function runner(answers: unknown[]) {
  const claude = fakeClaude(answers);
  const ffmpeg: string[][] = [];
  const run: Runner = async (command, args, options) => {
    if (command !== 'ffmpeg') {
      return claude.run(command, args, options);
    }
    ffmpeg.push([...args]);
    return { code: 0, stdout: '', stderr: '' };
  };
  return { run, prompts: claude.prompts, ffmpeg };
}

let jobDir = '';
beforeEach(async () => {
  jobDir = await jobWithAnalysis(rows);
  await mkdir(join(jobDir, 'candidates'));
  await writeJson(join(jobDir, 'candidates', 'story.json'), { speakers: [], candidates: [] });
});
afterEach(async () => {
  await rm(jobDir, { recursive: true, force: true });
});

const withCandidates = (candidates: unknown[]) =>
  writeJson(join(jobDir, 'merged.json'), { candidates });
const readLooks = async () =>
  LooksSchema.parse(JSON.parse(await readFile(join(jobDir, 'looks.json'), 'utf8'))).looks;

describe('lookStep', () => {
  it('does look only at moments at least half silent', async () => {
    await withCandidates([merged('c01', 1, 1), merged('c02', 2, 4), merged('c03', 4, 5)]);
    const { run, prompts } = runner([answer(), answer()]);
    await lookStep(stepContext(run), 'full').run(jobDir);
    expect((await readLooks()).map((l) => l.id)).toEqual(['c01', 'c03']);
    expect(prompts).toHaveLength(2);
  });

  it('does stop at the 8 best by score', async () => {
    const odd = Array.from({ length: 10 }, (_, i) => 2 * i + 1);
    await withCandidates(odd.map((s, i) => merged(`c${s}`, s, s, 50 + i)));
    const { run, prompts } = runner(odd.map(() => answer()));
    await lookStep(stepContext(run), 'full').run(jobDir);
    expect(prompts).toHaveLength(8);
    expect((await readLooks()).map((l) => l.id)).toEqual([
      'c19',
      'c17',
      'c15',
      'c13',
      'c11',
      'c9',
      'c7',
      'c5',
    ]);
  });

  it('does write an empty file when no moment is mostly silent', async () => {
    await withCandidates([merged('c01', 2, 4)]);
    const { run, prompts, ffmpeg } = runner([]);
    await lookStep(stepContext(run), 'full').run(jobDir);
    expect(await readLooks()).toEqual([]);
    expect([prompts, ffmpeg]).toEqual([[], []]);
  });

  it('does write an empty file for a link’s job (no video yet)', async () => {
    await withCandidates([merged('c01', 1, 1)]);
    const { run, prompts } = runner([]);
    await lookStep(stepContext(run), 'sections').run(jobDir);
    expect(await readLooks()).toEqual([]);
    expect(prompts).toEqual([]);
  });

  it('does map the payoff tile to the word under it', async () => {
    await withCandidates([merged('c01', 1, 1)]);
    const { run, prompts, ffmpeg } = runner([answer(3)]);
    await lookStep(stepContext(run), 'full').run(jobDir);
    // Tiles at 11, 13, 15, 17, 19 s: tile 3 is the tick 15–16 s, word 2 + 5.
    expect(await readLooks()).toEqual([
      { id: 'c01', sentence: 1, seen: answer().seen, visible: true, payoffAt: 7 },
    ]);
    expect(ffmpeg).toHaveLength(1);
    expect(prompts[0]).toContain('[1] (0:10–0:20) no speech');
    expect(prompts[0]).toContain('sheet-1.jpg');
  });

  it('does tag a look without a payoff on the moment’s first sentence', async () => {
    await withCandidates([merged('c01', 4, 5)]);
    const { run } = runner([{ ...answer(), visible: false }]);
    await lookStep(stepContext(run), 'full').run(jobDir);
    expect(await readLooks()).toMatchObject([{ sentence: 4, visible: false, payoffAt: null }]);
  });

  it('does skip only the look Claude answers out of shape twice', async () => {
    await withCandidates([merged('c01', 1, 1, 90), merged('c03', 3, 3, 80)]);
    const bad = { seen: '', visible: true, payoffTile: 99 };
    const { run } = runner([bad, bad, answer()]);
    await lookStep(stepContext(run), 'full').run(jobDir);
    expect((await readLooks()).map((l) => l.id)).toEqual(['c03']);
  });
});
