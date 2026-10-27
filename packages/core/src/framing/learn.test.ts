import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeJson } from '../json-file.ts';
import { learnedCam } from './learn.ts';

const avatar = { x: 0, y: 0.5, w: 0.25, h: 0.5 };
const elsewhere = { x: 0.75, y: 0.5, w: 0.25, h: 0.5 };
const scene = (srcStart: number, srcEnd: number, cam: typeof avatar | null) => ({
  srcStart,
  srcEnd,
  cam,
  action: null,
});
const judge = (failures: { kind: string; detail: string }[]) => ({
  failures,
  summary: 's',
  verdict: failures.length ? 'hold' : 'post',
});
const short = (nn: string, failures: { kind: string; detail: string }[] = []) => ({
  nn,
  candidateId: `c${nn}`,
  error: null,
  judge: judge(failures),
});

let jobDir = '';
beforeEach(async () => {
  jobDir = await mkdtemp(join(tmpdir(), 'snipster-learn-'));
  await mkdir(join(jobDir, 'shorts'));
});
afterEach(async () => {
  await rm(jobDir, { recursive: true, force: true });
});

describe('learnedCam', () => {
  it('takes the cam area the director named longest in cleared Shorts, as an avatar', async () => {
    await writeJson(join(jobDir, 'shorts', 'judged.json'), {
      shorts: [short('01'), short('02', [{ kind: 'framing', detail: 'cut off' }])],
    });
    await writeJson(join(jobDir, 'shorts', '01.framing.json'), {
      feedback: null,
      scenes: [scene(0, 20, avatar), scene(20, 25, elsewhere), scene(25, 30, null)],
    });
    // A held Short's framing doesn't count, however long.
    await writeJson(join(jobDir, 'shorts', '02.framing.json'), {
      feedback: null,
      scenes: [scene(0, 100, elsewhere)],
    });
    expect(await learnedCam(jobDir)).toEqual({ ...avatar, avatar: true });
  });

  it('learns nothing when no cleared Short was framed by the director', async () => {
    await writeJson(join(jobDir, 'shorts', 'judged.json'), { shorts: [short('01')] });
    expect(await learnedCam(jobDir)).toBeNull();
  });
});
