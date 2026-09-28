import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MergedSchema, RankingSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';
import { promptText } from '../llm/prompts.ts';
import type { Pairing } from '../moments/tournament.ts';
import type { Runner } from '../proc.ts';
import { type Row, transcriptOf } from '../test-transcript.ts';
import { discoverStep, mergeStep } from './discover.ts';
import { judgeRound, rankStep } from './rank.ts';

// 30 sentences of 10 s: candidates of 2–4 sentences are valid clips.
const rows: Row[] = Array.from({ length: 30 }, (_, i) => [
  i * 10,
  i * 10 + 10,
  'SPEAKER_00',
  `s${i}`,
]);

async function jobWithAnalysis(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'snipster-moments-'));
  const transcript = transcriptOf(rows);
  await writeJson(join(dir, 'transcript.json'), transcript);
  await writeJson(join(dir, 'signals.json'), {
    sentences: transcript.sentences.map((s) => ({
      index: s.index,
      loudnessLufs: -20,
      wordsPerSecond: 2,
      speakerSwitch: false,
      smile: 0,
      surprise: 0,
    })),
  });
  await writeJson(join(dir, 'audio_events.json'), { events: [] });
  await writeJson(join(dir, 'shots.json'), { shots: [{ index: 0, start: 0, end: 300 }] });
  await writeJson(join(dir, 'metadata.json'), {
    title: 'Episode',
    description: '',
    channel: 'Channel',
    uploadDate: null,
  });
  await writeJson(join(dir, 'probe.json'), {
    durationS: 300,
    width: 1920,
    height: 1080,
    fps: 30,
    reencoded: false,
  });
  return dir;
}

const candidate = (from: number, to: number, score: number) => ({
  ranges: [{ from, to }],
  score,
  hook: 'h',
  payoff: 'p',
  needsContext: false,
  why: `${from}-${to}`,
});

// Plays `claude`: discovery gets the queued answers; ranking prefers the earlier clip in each pair.
function fakeClaude(discoveries: unknown[]) {
  const prompts: string[] = [];
  const run: Runner = async (_command, args, options) => {
    const prompt = options?.input ?? '';
    prompts.push(prompt);
    const ranking = args.join(' ').includes('compare candidate clips');
    const output = ranking ? pickEarlier(prompt) : discoveries.shift();
    const event = { type: 'result', is_error: false, structured_output: output };
    return { code: 0, stdout: `${JSON.stringify(event)}\n`, stderr: '' };
  };
  return { run, prompts };
}

function pickEarlier(prompt: string) {
  const pairs = [...prompt.matchAll(/Pair (\d+): A = (c\d+), B = (c\d+)/g)];
  return {
    verdicts: pairs.map(([, pair, a, b]) => ({
      pair: Number(pair),
      winner: (a ?? '') < (b ?? '') ? 'A' : 'B',
      close: false,
      reason: 'earlier is better',
    })),
  };
}

const ctx = (run: Runner) => ({ run, workerDir: 'worker', ytDlp: 'yt-dlp', log: () => {} });

let jobDir = '';
beforeEach(async () => {
  jobDir = await jobWithAnalysis();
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
      mergeStep,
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
      mergeStep,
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
