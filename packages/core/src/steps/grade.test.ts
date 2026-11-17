import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { GradesSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fixture } from '../fake-http.ts';
import { writeJson } from '../json-file.ts';
import type { Row } from '../test-transcript.ts';
import { gradeStep } from './grade.ts';
import { fakeClaude, jobWithAnalysis, stepContext } from './test-job.ts';

const rows: Row[] = Array.from({ length: 40 }, (_, i) => [
  i * 10,
  i * 10 + 10,
  'SPEAKER_00',
  `line ${i}.`,
]);

const merged = (id: string, from: number) => ({
  id,
  ranges: [{ from, to: from + 2 }],
  spans: [{ start: from * 10, end: from * 10 + 30 }],
  durationS: 30,
  score: 70,
  lenses: ['story' as const],
  hook: `hook ${id}`,
  payoff: `payoff ${id}`,
  reasons: [`story: ${id}`],
});

// The recorded grades of a real 4-moment game stream (fixtures/llm/README.md).
const recorded = () => JSON.parse(fixture('llm/grade.game-stream.json'));

let jobDir = '';
beforeEach(async () => {
  jobDir = await jobWithAnalysis(rows);
  const ids = ['c01', 'c02', 'c03', 'c04'];
  await writeJson(join(jobDir, 'merged.json'), {
    candidates: ids.map((id, i) => merged(id, i * 8)),
  });
  await mkdir(join(jobDir, 'candidates'));
  await writeJson(join(jobDir, 'candidates', 'story.json'), { speakers: [], candidates: [] });
});
afterEach(async () => {
  await rm(jobDir, { recursive: true, force: true });
});

const readGrades = async () =>
  GradesSchema.parse(JSON.parse(await readFile(join(jobDir, 'grades.json'), 'utf8')));

describe('gradeStep', () => {
  it('grades every moment in one call and saves the grades', async () => {
    const { run, prompts } = fakeClaude([recorded()]);
    await gradeStep(stepContext(run)).run(jobDir);
    expect((await readGrades()).grades.map((g) => [g.id, g.grade])).toEqual([
      ['c01', 'weak'],
      ['c02', 'weak'],
      ['c03', 'maybe'],
      ['c04', 'maybe'],
    ]);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('Candidates to grade (4)');
    expect(prompts[0]).toContain('### c04 (');
  });

  it('asks Claude nothing when no moment was found', async () => {
    await writeJson(join(jobDir, 'merged.json'), { candidates: [] });
    const { run, prompts } = fakeClaude([]);
    await gradeStep(stepContext(run)).run(jobDir);
    expect(await readGrades()).toEqual({ grades: [] });
    expect(prompts).toHaveLength(0);
  });
});
