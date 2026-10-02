import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ShortsSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeJson } from '../json-file.ts';
import type { Runner } from '../proc.ts';
import type { Row } from '../test-transcript.ts';
import { finalIntent, reviewStep } from './review.ts';
import { fakeClaude, jobWithAnalysis, stepContext } from './test-job.ts';

// 60 sentences of 10 s with 5 words each: word i spans [2 i, 2 i + 2].
const rows: Row[] = Array.from({ length: 60 }, (_, i) => [
  i * 10,
  i * 10 + 10,
  'SPEAKER_00',
  `a${i} b${i} c${i} d${i} e${i}.`,
]);

const intent = (to = 264) => ({
  hook: null,
  segments: [{ from: 250, to }],
  hookText: null,
  skip: null,
  keepPauses: [],
  meta: { title: 'The twist', description: 'A twist.', hashtags: ['#shorts'] },
  thumbnailWord: 255,
  why: 'Strong hook.',
});

const answer = (verdict: 'pass' | 'fix' | 'drop', fix: object | null = null) => ({
  verdict,
  issues: verdict === 'pass' ? [] : [{ atS: 4.5, problem: 'the cam panel is empty' }],
  reason: `${verdict} reason`,
  intent: fix,
});

// The worker's facecam scan finds no face (the scan file lists the spans and no samples).
const noCam: Runner = async (_command, args, options) => {
  const [spansPath = '', outPath = ''] = args.slice(-2);
  const { spans } = JSON.parse(await readFile(spansPath, 'utf8')) as { spans: unknown[] };
  await writeFile(outPath, JSON.stringify({ spans, samples: [] }));
  options?.onLine?.('{"type":"result","command":"camfind"}');
  return { code: 0, stdout: '', stderr: '' };
};

// Claude from a queue; ffmpeg succeeds (a loudness pass prints its measurement) without output.
function runner(answers: unknown[]) {
  const claude = fakeClaude(answers);
  const ffmpeg: string[][] = [];
  const run: Runner = async (command, args, options) => {
    if (args.includes('camfind')) {
      return noCam(command, args, options);
    }
    if (command !== 'ffmpeg') {
      return claude.run(command, args, options);
    }
    ffmpeg.push([...args]);
    const measured = { input_i: '-20', input_tp: '-3', input_lra: '5', input_thresh: '-30' };
    const stderr = args.join(' ').includes('print_format=json')
      ? JSON.stringify({ ...measured, target_offset: '0' })
      : '';
    return { code: 0, stdout: '', stderr };
  };
  return { run, prompts: claude.prompts, ffmpeg };
}

let jobDir = '';
beforeEach(async () => {
  jobDir = await jobWithAnalysis(rows);
  await writeJson(join(jobDir, 'faces.json'), { fps: 5, tracks: [] });
  await writeJson(join(jobDir, 'speakers.json'), { tracks: [] });
  await mkdir(join(jobDir, 'candidates'));
  await writeJson(join(jobDir, 'candidates', 'story.json'), { speakers: [], candidates: [] });
  await writeJson(join(jobDir, 'merged.json'), {
    candidates: [
      {
        id: 'c01',
        ranges: [{ from: 50, to: 52 }],
        spans: [{ start: 500, end: 530 }],
        durationS: 30,
        score: 70,
        lenses: ['story'],
        hook: 'h',
        payoff: 'p',
        reasons: ['r'],
      },
    ],
  });
  await mkdir(join(jobDir, 'shorts'));
  await writeJson(join(jobDir, 'shorts', '01.intent.json'), intent());
  await writeJson(join(jobDir, 'shorts', '01.edl.json'), {
    source: { width: 1920, height: 1080 },
    inputs: [{ srcStart: 500, srcEnd: 530 }],
    pieces: [],
    captions: [],
    hookText: null,
    durationS: 30,
    thumbnailS: 1,
    meta: intent().meta,
  });
  await writeJson(join(jobDir, 'shorts', 'rendered.json'), {
    shorts: [{ nn: '01', candidateId: 'c01', error: null, durationS: 30, title: 'The twist' }],
  });
});
afterEach(async () => {
  await rm(jobDir, { recursive: true, force: true });
});

const reviewed = async () => {
  const text = await readFile(join(jobDir, 'shorts', 'reviewed.json'), 'utf8');
  return ShortsSchema.parse(JSON.parse(text)).shorts[0];
};

describe('reviewStep', () => {
  it('keeps a Short that passes and shows Claude its frames', async () => {
    const { run, prompts } = runner([answer('pass')]);
    await reviewStep(stepContext(run), null).run(jobDir);
    expect(await reviewed()).toMatchObject({ error: null, review: { rounds: 1, issues: [] } });
    expect(prompts[0]).toContain(join(jobDir, 'shorts', 'review', '01', 'sheet.jpg'));
    expect(prompts[0]).toContain('a50{250}');
  });

  it('renders a fix and reviews it once more', async () => {
    const { run, ffmpeg } = runner([answer('fix', intent(259)), answer('pass')]);
    await reviewStep(stepContext(run), null).run(jobDir);
    expect(await reviewed()).toMatchObject({ error: null, review: { rounds: 2 } });
    expect((await finalIntent(jobDir, '01')).segments).toEqual([{ from: 250, to: 259 }]);
    expect(ffmpeg.some((args) => args.includes('shorts/01.mp4'))).toBe(true);
  });

  it('asks again when a fix breaks the edit rules', async () => {
    const tooShort = intent(252);
    const { run, prompts } = runner([answer('fix', tooShort), answer('pass')]);
    await reviewStep(stepContext(run), null).run(jobDir);
    expect(prompts[1]).toContain('keep them between 15 and 60 s');
    expect((await reviewed())?.error).toBeNull();
  });

  it('drops a Short whose problem no edit can fix', async () => {
    const { run } = runner([answer('drop')]);
    await reviewStep(stepContext(run), null).run(jobDir);
    expect((await reviewed())?.error).toBe('dropped in review: drop reason');
  });

  it('drops a Short that still needs a fix after the second round', async () => {
    const { run } = runner([answer('fix', intent(259)), answer('fix', intent(264))]);
    await reviewStep(stepContext(run), null).run(jobDir);
    expect(await reviewed()).toMatchObject({ error: 'dropped in review: fix reason' });
    expect((await reviewed())?.review?.issues).toHaveLength(2);
  });

  it('reviews the fixed edit again on a rerun, since the video on disk was rendered from it', async () => {
    const { run, prompts } = runner([answer('fix', intent(259)), answer('pass'), answer('pass')]);
    await reviewStep(stepContext(run), null).run(jobDir);
    await reviewStep(stepContext(run), null).run(jobDir);
    expect(prompts[2]).toContain('"to": 259');
    expect(existsSync(join(jobDir, 'shorts', '01.fix.json'))).toBe(true);
  });
});
