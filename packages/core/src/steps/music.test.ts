import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MusicFileSchema } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readJson, writeJson } from '../json-file.ts';
import type { Runner } from '../proc.ts';
import { MUSIC_FILE, musicStep, pickBeds } from './music.ts';
import { stepContext } from './test-job.ts';

let root = '';
let jobDir = '';
let library = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'snipster-music-'));
  jobDir = join(root, 'job1');
  library = join(root, 'music');
  await mkdir(join(jobDir, 'shorts'), { recursive: true });
  await mkdir(library);
  const shorts = [
    { nn: '01', candidateId: 'c1', error: null },
    { nn: '02', candidateId: 'c2', error: null },
    { nn: '03', candidateId: 'c3', error: 'skipped: dull' },
  ];
  await writeJson(join(jobDir, 'shorts', 'index.json'), { shorts });
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const LOUDNORM =
  '{"input_i":"-17.5","input_tp":"-1","input_lra":"3","input_thresh":"-28","target_offset":"0"}';

// ffmpeg measures each track; the worker (process boundary) writes the loops into its folder.
function fakeTools(calls: string[]): Runner {
  return async (command, args, options) => {
    calls.push(command === 'uv' ? 'worker music' : `ffmpeg ${args[3]}`);
    if (command === 'uv') {
      await writeFile(join(args.at(-1) ?? '', 'phonk.wav'), 'wav');
      options?.onLine?.('{"type":"result","command":"music"}');
    }
    return { code: 0, stdout: '', stderr: command === 'ffmpeg' ? LOUDNORM : '' };
  };
}

const bedsOf = async () => (await readJson(join(jobDir, MUSIC_FILE), MusicFileSchema)).shorts;

describe('pickBeds', () => {
  it('does give two Shorts in a row different tracks', () => {
    const picks = pickBeds(['a', 'b', 'c'], 'job1', ['01', '02', '03', '04']);
    picks.slice(1).forEach((p, i) => {
      expect(p.track).not.toBe(picks[i]?.track);
    });
  });

  it('does start each Short within the first minute of its track', () => {
    for (const { offsetS } of pickBeds(['a'], 'job1', ['01', '02'])) {
      expect(offsetS).toBeGreaterThanOrEqual(0);
      expect(offsetS).toBeLessThan(60);
    }
  });
});

describe('musicStep', () => {
  it('does use the user’s own tracks, copied into the job and measured once each', async () => {
    await writeFile(join(library, 'a.mp3'), 'mp3');
    await writeFile(join(library, 'notes.txt'), 'not a track');
    const calls: string[] = [];
    await musicStep(stepContext(fakeTools(calls)), library).run(jobDir);
    const beds = await bedsOf();
    expect(Object.keys(beds)).toEqual(['01', '02']);
    expect(beds['01']).toMatchObject({ file: 'music/a.mp3', lufs: -17.5 });
    expect(existsSync(join(jobDir, 'music', 'a.mp3'))).toBe(true);
    expect(calls).toEqual(['ffmpeg music/a.mp3']);
  });

  it('does make the loops once when the library has no tracks', async () => {
    const calls: string[] = [];
    await musicStep(stepContext(fakeTools(calls)), library).run(jobDir);
    expect((await bedsOf())['02']?.file).toBe('music/phonk.wav');
    await musicStep(stepContext(fakeTools(calls)), library).run(jobDir);
    expect(calls.filter((c) => c === 'worker music')).toHaveLength(1);
  });

  it('does give no Short music without a library', async () => {
    const calls: string[] = [];
    await musicStep(stepContext(fakeTools(calls)), null).run(jobDir);
    expect(await bedsOf()).toEqual({});
    expect(calls).toEqual([]);
  });
});
