import { readFile } from 'node:fs/promises';
import {
  discoverSchema,
  EdlIntentSchema,
  gradesSchema,
  pairVerdictsSchema,
} from '@snipster/shared';
import { describe, expect, it } from 'vitest';

// Real structured outputs (fixtures/llm/README.md). If a schema change breaks them, re-record.
const fixture = async (name: string): Promise<unknown> =>
  JSON.parse(await readFile(new URL(`../../../../fixtures/llm/${name}`, import.meta.url), 'utf8'));

describe('recorded Claude answers', () => {
  it('parses the discovery answer of a 2.6 h podcast (3065 sentences), including a montage', async () => {
    const answer = discoverSchema(3065).parse(await fixture('discover-story.podcast.json'));
    expect(answer.speakers.map((s) => s.name)).toEqual(['David Goggins', 'Andrew Huberman']);
    expect(answer.candidates[0]?.ranges).toHaveLength(3);
  });

  it('parses a ranking answer with one verdict per pair', async () => {
    const answer = pairVerdictsSchema(8).parse(await fixture('rank.round.json'));
    expect(answer.verdicts.map((v) => v.pair).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
  });

  it('parses a grade answer for a 4-moment game stream, one grade per moment', async () => {
    const answer = gradesSchema(['c01', 'c02', 'c03', 'c04']).parse(
      await fixture('grade.game-stream.json'),
    );
    expect(answer.grades.map((g) => g.grade)).toEqual(['weak', 'weak', 'maybe', 'maybe']);
  });

  it('rejects a grade answer that leaves a moment out', async () => {
    const answer = (await fixture('grade.game-stream.json')) as { grades: unknown[] };
    const partial = { grades: answer.grades.slice(1) };
    expect(gradesSchema(['c01', 'c02', 'c03', 'c04']).safeParse(partial).success).toBe(false);
  });

  it('parses a narrated design answer for a game stream, with a start and an end line', async () => {
    const intent = EdlIntentSchema.parse(await fixture('design.game-stream.json'));
    expect(intent.narration.map((line) => line.at)).toEqual(['start', 'end']);
  });
});
