import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { RenderEdlSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readJson, writeJson } from '../json-file.ts';
import type { Runner } from '../proc.ts';
import { renderStep } from '../steps/shorts.ts';
import { fakeClaude, jobWithAnalysis, stepContext } from '../steps/test-job.ts';
import type { Row } from '../test-transcript.ts';

// 60 sentences of 10 s with 5 words each: word i spans [2 i, 2 i + 2]. One camera shot.
const rows: Row[] = Array.from({ length: 60 }, (_, i) => [
  i * 10,
  i * 10 + 10,
  'SPEAKER_00',
  `a${i} b${i} c${i} d${i} e${i}.`,
]);

const intent = {
  hook: null,
  segments: [{ from: 250, to: 264 }],
  hookText: null,
  skip: null,
  keepPauses: [],
  meta: { title: 'The twist', description: 'A twist.', hashtags: ['#shorts'] },
  thumbnailWord: 255,
  why: 'Strong hook.',
};

const OPUS = { model: 'opus', effort: 'high' } as const;
// The avatar bottom left, the game action right of the middle.
const directed = { scenes: [{ scene: 1, cam: 'A6:C9', action: 'H2:K6', note: 'avatar' }] };

// Claude from a queue; the facecam scan finds nothing; ffmpeg succeeds without output.
function runner(answers: unknown[]) {
  const claude = fakeClaude(answers);
  const ffmpeg: string[][] = [];
  const run: Runner = async (command, args, options) => {
    if (args.includes('camfind')) {
      const [spansPath = '', outPath = ''] = args.slice(-2);
      const { spans } = JSON.parse(await readFile(spansPath, 'utf8')) as { spans: unknown[] };
      await writeFile(outPath, JSON.stringify({ spans, samples: [] }));
      options?.onLine?.('{"type":"result","command":"camfind"}');
      return { code: 0, stdout: '', stderr: '' };
    }
    if (command !== 'ffmpeg') {
      return claude.run(command, args, options);
    }
    ffmpeg.push([...args]);
    const loudness = { input_i: '-20', input_tp: '-3', input_lra: '5', input_thresh: '-30' };
    const stderr = args.join(' ').includes('print_format=json')
      ? JSON.stringify({ ...loudness, target_offset: '0' })
      : '';
    return { code: 0, stdout: '', stderr };
  };
  return { run, prompts: claude.prompts, ffmpeg };
}

let jobDir = '';
beforeEach(async () => {
  // No face anywhere: without the director the Short is all blurred full frame.
  jobDir = await jobWithAnalysis(rows);
  await writeJson(join(jobDir, 'faces.json'), { fps: 5, tracks: [] });
  await writeJson(join(jobDir, 'speakers.json'), { tracks: [] });
  await mkdir(join(jobDir, 'shorts'));
  await writeJson(join(jobDir, 'shorts', 'index.json'), {
    shorts: [{ nn: '01', candidateId: 'c01', error: null }],
  });
  await writeJson(join(jobDir, 'shorts', '01.intent.json'), intent);
});
afterEach(async () => {
  await rm(jobDir, { recursive: true, force: true });
});

const layouts = async () =>
  (await readJson(join(jobDir, 'shorts', '01.edl.json'), RenderEdlSchema)).pieces.map(
    (p) => p.layout,
  );

describe('the framing director in the render step', () => {
  it('asks Claude where the cam is when the scan found none, and frames the Short with it', async () => {
    const { run, prompts, ffmpeg } = runner([directed]);
    await renderStep(stepContext(run), null, 'full', OPUS).run(jobDir);
    expect(prompts[0]).toContain(join(jobDir, 'shorts', 'framing', '01', 'scene-1.jpg'));
    expect(prompts[0]).toContain('The facecam scan found no cam');
    expect(ffmpeg.some((args) => args.join(' ').includes('drawgrid'))).toBe(true);
    expect(new Set(await layouts())).toEqual(new Set(['stream']));
    expect(existsSync(join(jobDir, 'shorts', '01.framing.json'))).toBe(true);
  });

  it('never asks without a director model (the blurred full frame stays)', async () => {
    const { run, prompts } = runner([]);
    await renderStep(stepContext(run), null, 'full').run(jobDir);
    expect(prompts).toEqual([]);
    expect(new Set(await layouts())).toEqual(new Set(['fallback']));
  });

  it('asks where the action is for an action Short, even with a cam box drawn', async () => {
    // A crash under the whole Short (words 250–264 span 500–530 s).
    const crash = { label: 'crash', start: 500, end: 530, confidence: 0.9 };
    await writeJson(join(jobDir, 'audio_events.json'), { events: [crash] });
    const { run, prompts } = runner([directed]);
    const cam = { x: 0, y: 0.6, w: 0.2, h: 0.4 };
    await renderStep(stepContext(run), cam, 'full', OPUS).run(jobDir);
    expect(prompts[0]).toContain('This is an action Short');
  });

  it('never asks for a channel with a cam box drawn', async () => {
    const { run, prompts } = runner([]);
    const cam = { x: 0, y: 0.6, w: 0.2, h: 0.4 };
    await renderStep(stepContext(run), cam, 'full', OPUS).run(jobDir);
    expect(prompts).toEqual([]);
  });
});
