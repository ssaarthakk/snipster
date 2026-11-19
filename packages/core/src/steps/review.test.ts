import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ShortsSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeJson } from '../json-file.ts';
import type { Runner } from '../proc.ts';
import type { Row } from '../test-transcript.ts';
import { refixShort, trimmedIntent } from './edits.ts';
import { healHeld } from './judge.ts';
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
  hookOptions: [],
  format: 'single' as const,
  freezeAt: null,
  hookText: null,
  skip: null,
  keepPauses: [],
  meta: { title: 'The twist', description: 'A twist.', hashtags: ['#shorts'] },
  thumbnailWord: 255,
  narration: [{ at: 'start' as const, text: 'Nobody saw this one coming.' }],
  why: 'Strong hook.',
});

const answer = (verdict: 'pass' | 'fix' | 'reframe' | 'drop', fix: object | null = null) => ({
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

// A channel with its cam box drawn: the scan finds no face here, and a drawn box means the framing
// director is only asked for a reframe.
const CAM = { x: 0, y: 0.6, w: 0.2, h: 0.4 };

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

describe('Review edits', () => {
  it('does render the Short with the picked hook and save it as its fix', async () => {
    const { run, ffmpeg } = runner([]);
    const hooked = {
      ...(await finalIntent(jobDir, '01')),
      hookText: 'He robbed 3 banks?',
      segments: [{ from: 250, to: 259 }],
    };
    const heal = { cam: CAM, llm: { model: 'opus', effort: 'high' } } as const;
    await refixShort(stepContext(run), jobDir, { nn: '01', intent: hooked }, heal);
    expect((await finalIntent(jobDir, '01')).hookText).toBe('He robbed 3 banks?');
    expect(ffmpeg.some((args) => args.includes('shorts/01.mp4'))).toBe(true);
    const listed = await readFile(join(jobDir, 'shorts', 'rendered.json'), 'utf8');
    expect(ShortsSchema.parse(JSON.parse(listed)).shorts[0]?.durationS).not.toBe(30);
  });

  it('does end the Short a word earlier when you trim a second off its end', async () => {
    const intent = await finalIntent(jobDir, '01');
    const trimmed = await trimmedIntent(jobDir, 'c01', intent, { edge: 'end', by: -1 });
    expect(typeof trimmed === 'string' ? trimmed : trimmed.segments).toEqual([
      { from: 250, to: 263 },
    ]);
  });
});

describe('reviewStep', () => {
  it('keeps a Short that passes and shows Claude its frames', async () => {
    const { run, prompts } = runner([answer('pass')]);
    await reviewStep(stepContext(run), CAM).run(jobDir);
    expect(await reviewed()).toMatchObject({ error: null, review: { rounds: 1, issues: [] } });
    expect(prompts[0]).toContain(join(jobDir, 'shorts', 'review', '01', 'sheet.jpg'));
    expect(prompts[0]).toContain('a50{250}');
  });

  it('renders a fix and reviews it once more', async () => {
    const { run, ffmpeg } = runner([answer('fix', intent(259)), answer('pass')]);
    await reviewStep(stepContext(run), CAM).run(jobDir);
    expect(await reviewed()).toMatchObject({ error: null, review: { rounds: 2 } });
    expect((await finalIntent(jobDir, '01')).segments).toEqual([{ from: 250, to: 259 }]);
    expect(ffmpeg.some((args) => args.includes('shorts/01.mp4'))).toBe(true);
  });

  it('asks again when a fix breaks the edit rules', async () => {
    const tooShort = intent(252);
    const { run, prompts } = runner([answer('fix', tooShort), answer('pass')]);
    await reviewStep(stepContext(run), CAM).run(jobDir);
    expect(prompts[1]).toContain('keep them between 15 and 60 s');
    expect((await reviewed())?.error).toBeNull();
  });

  it('drops a Short whose problem no edit can fix', async () => {
    const { run } = runner([answer('drop')]);
    await reviewStep(stepContext(run), CAM).run(jobDir);
    expect((await reviewed())?.error).toBe('dropped in review: drop reason');
  });

  it('does keep a live cut’s Short the editor would drop, flagged for you', async () => {
    const { run } = runner([answer('drop')]);
    await reviewStep(stepContext(run), CAM, undefined, true).run(jobDir);
    expect(await reviewed()).toMatchObject({
      error: null,
      flags: ['The editor would have dropped it: drop reason'],
    });
  });

  it('drops a Short that still needs a fix after the third round', async () => {
    const fixes = [intent(259), intent(264), intent(269)].map((i) => answer('fix', i));
    const { run } = runner(fixes);
    await reviewStep(stepContext(run), CAM).run(jobDir);
    expect(await reviewed()).toMatchObject({ error: 'dropped in review: fix reason' });
    expect((await reviewed())?.review?.issues).toHaveLength(3);
  });

  it('has a Short reframed from its issues and reviews the new framing', async () => {
    const reframe = { ...answer('reframe'), issues: [{ atS: 3, problem: 'avatar cut off' }] };
    const directed = { scenes: [{ scene: 1, cam: 'A6:C9', action: null, note: 'avatar' }] };
    const { run, prompts } = runner([reframe, directed, answer('pass')]);
    await reviewStep(stepContext(run), CAM).run(jobDir);
    expect(prompts[1]).toContain('3 s: avatar cut off');
    expect(await reviewed()).toMatchObject({ error: null, review: { rounds: 2 } });
    expect(existsSync(join(jobDir, 'shorts', '01.framing.json'))).toBe(true);
  });

  it('reviews the fixed edit again on a rerun, since the video on disk was rendered from it', async () => {
    const { run, prompts } = runner([answer('fix', intent(259)), answer('pass'), answer('pass')]);
    await reviewStep(stepContext(run), CAM).run(jobDir);
    await reviewStep(stepContext(run), CAM).run(jobDir);
    expect(prompts[2]).toContain('"to": 259');
    expect(existsSync(join(jobDir, 'shorts', '01.fix.json'))).toBe(true);
  });
});

describe('healHeld (Fix & recheck)', () => {
  const OPUS = { model: 'opus', effort: 'high' } as const;
  const held = { failures: [{ kind: 'framing', detail: 'avatar cut off at 3 s' }], summary: 's' };
  const options = { llm: OPUS, maxPosts: 4, heal: { cam: CAM, llm: OPUS } };
  const judged = async () =>
    ShortsSchema.parse(JSON.parse(await readFile(join(jobDir, 'shorts', 'judged.json'), 'utf8')))
      .shorts[0];

  beforeEach(async () => {
    await mkdir(join(jobDir, 'shorts', 'review', '01'), { recursive: true });
    await writeJson(join(jobDir, 'shorts', 'judged.json'), {
      shorts: [
        {
          nn: '01',
          candidateId: 'c01',
          error: null,
          durationS: 30,
          title: 'The twist',
          judge: { ...held, verdict: 'hold' },
        },
      ],
    });
  });

  it('gives the check’s failures to the editor, reframes, and posts when the recheck passes', async () => {
    const directed = { scenes: [{ scene: 1, cam: 'A6:C9', action: null, note: 'avatar' }] };
    const clean = { failures: [], summary: 's' };
    const { run, prompts } = runner([answer('reframe'), directed, answer('pass'), clean]);
    const judge = await healHeld(stepContext(run), jobDir, '01', options);
    expect(prompts[0]).toContain('A final check found this wrong:\nframing: avatar cut off at 3 s');
    expect(judge.verdict).toBe('post');
    expect(await judged()).toMatchObject({ error: null, healed: true, judge: { verdict: 'post' } });
  });

  it('does not send a Short held only for its moment back to the editor', async () => {
    const flagged = { failures: [{ kind: 'moment', detail: 'Graded weak: no payoff' }] };
    await writeJson(join(jobDir, 'shorts', 'judged.json'), {
      shorts: [
        {
          nn: '01',
          candidateId: 'c01',
          error: null,
          judge: { ...flagged, summary: 's', verdict: 'hold' },
        },
      ],
    });
    const { run, prompts } = runner([]);
    const judge = await healHeld(stepContext(run), jobDir, '01', options);
    expect(judge).toMatchObject({ verdict: 'hold', ...flagged });
    expect(prompts).toHaveLength(0);
  });

  it('keeps the Short held, never dropped, when the editor can’t fix it', async () => {
    const { run } = runner([answer('drop')]);
    const judge = await healHeld(stepContext(run), jobDir, '01', options);
    expect(judge.verdict).toBe('hold');
    expect(await judged()).toMatchObject({ error: null, judge: { verdict: 'hold' } });
  });
});
