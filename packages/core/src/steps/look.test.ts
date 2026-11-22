import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LooksSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeJson } from '../json-file.ts';
import type { Runner } from '../proc.ts';
import type { Row } from '../test-transcript.ts';
import { lookStep } from './look.ts';
import { fakeClaude, jobWithAnalysis, stepContext } from './test-job.ts';
import { arg, stream } from './test-stream.ts';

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
    await lookStep(stepContext(run), 'full', 'episode.mp4').run(jobDir);
    expect((await readLooks()).map((l) => l.id)).toEqual(['c01', 'c03']);
    expect(prompts).toHaveLength(2);
  });

  it('does stop at the 8 best by score', async () => {
    const odd = Array.from({ length: 10 }, (_, i) => 2 * i + 1);
    await withCandidates(odd.map((s, i) => merged(`c${s}`, s, s, 50 + i)));
    const { run, prompts } = runner(odd.map(() => answer()));
    await lookStep(stepContext(run), 'full', 'episode.mp4').run(jobDir);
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
    await lookStep(stepContext(run), 'full', 'episode.mp4').run(jobDir);
    expect(await readLooks()).toEqual([]);
    expect([prompts, ffmpeg]).toEqual([[], []]);
  });

  it('does map the payoff tile to the word under it', async () => {
    await withCandidates([merged('c01', 1, 1)]);
    const { run, prompts, ffmpeg } = runner([answer(3)]);
    await lookStep(stepContext(run), 'full', 'episode.mp4').run(jobDir);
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
    await lookStep(stepContext(run), 'full', 'episode.mp4').run(jobDir);
    expect(await readLooks()).toMatchObject([{ sentence: 4, visible: false, payoffAt: null }]);
  });

  it('does skip only the look Claude answers out of shape twice', async () => {
    await withCandidates([merged('c01', 1, 1, 90), merged('c03', 3, 3, 80)]);
    const bad = { seen: '', visible: true, payoffTile: 99 };
    const { run } = runner([bad, bad, answer()]);
    await lookStep(stepContext(run), 'full', 'episode.mp4').run(jobDir);
    expect((await readLooks()).map((l) => l.id)).toEqual(['c03']);
  });
});

// A link's job: Claude from a queue, and a stream to download the looked-at windows from.
function linkRunner(answers: unknown[], options: Parameters<typeof stream>[1] = {}) {
  const claude = fakeClaude(answers);
  const video = stream(jobDir, options);
  const run: Runner = async (command, args, opts) =>
    (command === 'claude' ? claude : video).run(command, args, opts);
  return { run, prompts: claude.prompts, calls: video.calls };
}

const lookAtLink = (run: Runner) =>
  lookStep(stepContext(run), 'sections', 'https://v/1').run(jobDir);
const downloads = (calls: readonly string[][]) =>
  calls.filter((c) => c.includes('--download-sections'));

describe('lookStep on a link', () => {
  beforeEach(async () => {
    await writeJson(join(jobDir, 'media.json'), { durationS: 240 });
    await writeFile(join(jobDir, 'audio.wav'), '');
    // Two moments far apart: 30–40 s and 210–220 s.
    await withCandidates([merged('c03', 3, 3), merged('c21', 21, 21)]);
  });

  it('does download only the looked-at windows into look/ and delete them after', async () => {
    const { run, calls } = linkRunner([answer(), answer()]);
    await lookAtLink(run);
    const sections = downloads(calls);
    expect(sections.map((c) => arg(c, '--download-sections'))).toEqual(['*20-50', '*200-230']);
    expect(sections.map((c) => arg(c, '-o'))).toEqual([
      'look/video/00.%(ext)s',
      'look/video/01.%(ext)s',
    ]);
    // 480p is plenty for 512 px tiles (Twitch, YouTube and Kick all had it, checked 2026-11-22).
    expect(arg(sections[0] ?? [], '-f')).toBe(
      'b[protocol^=m3u8][height<=480]/bv*[protocol^=m3u8][height<=480][vcodec^=avc1]+ba[protocol^=m3u8]/bv*[protocol^=m3u8][height<=480]+ba[protocol^=m3u8]/' +
        'b[protocol^=m3u8][height<=1440]/bv*[protocol^=m3u8][height<=1440][vcodec^=avc1]+ba[protocol^=m3u8]/bv*[protocol^=m3u8][height<=1440]+ba[protocol^=m3u8]',
    );
    expect((await readLooks()).map((l) => l.id)).toEqual(['c03', 'c21']);
    expect(existsSync(join(jobDir, 'look', 'video'))).toBe(false);
  }, 60_000);

  it('does leave video/ and the fetch-video manifest alone', async () => {
    await mkdir(join(jobDir, 'video'));
    await mkdir(join(jobDir, 'manifests'));
    const kept = ['video/00.mp4', 'video/info.json', 'manifests/fetch-video.json'];
    await Promise.all(kept.map((path) => writeFile(join(jobDir, path), path)));
    const { run } = linkRunner([answer(), answer()]);
    await lookAtLink(run);
    const contents = await Promise.all(kept.map((path) => readFile(join(jobDir, path), 'utf8')));
    expect(contents).toEqual(kept);
  }, 60_000);

  it('does skip a look whose section can’t be aligned', async () => {
    const { run, prompts } = linkRunner([], { unrelated: true });
    await lookAtLink(run);
    expect(await readLooks()).toEqual([]);
    expect(prompts).toEqual([]);
  }, 60_000);

  it('does stop the job when a download fails', async () => {
    const { run } = linkRunner([], { failAt: 20 });
    await expect(lookAtLink(run)).rejects.toThrow(/unable to download/);
    expect(existsSync(join(jobDir, 'look', 'video'))).toBe(false);
  }, 60_000);
});
