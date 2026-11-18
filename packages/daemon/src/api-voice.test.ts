import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_SETTINGS } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { call, deps, jobsRoot } from './api-test-kit.ts';
import { candidateFile, narratorFor } from './voice.ts';

const addCandidate = async (n: number) => {
  await mkdir(join(jobsRoot(), 'voice', 'candidates'), { recursive: true });
  await writeFile(candidateFile(jobsRoot(), n), 'flac');
};

describe('the narrator voice', () => {
  it('does list the designed candidates and keep the one picked as the reference', async () => {
    const d = deps();
    await addCandidate(2);
    expect((await call(d, 'GET', '/voice')).body).toMatchObject({ candidates: [2], picked: null });
    expect(narratorFor(DEFAULT_SETTINGS, jobsRoot())).toBeNull();
    expect((await call(d, 'POST', '/voice/pick/2')).body).toMatchObject({ picked: 2 });
    const narrator = narratorFor(DEFAULT_SETTINGS, jobsRoot());
    expect(narrator?.voice.reference).toBe(join(jobsRoot(), 'voice', 'reference.flac'));
    expect(narrator?.voice.text).toContain('Nobody in chat');
  });

  it('does refuse a candidate that was never designed', async () => {
    expect((await call(deps(), 'POST', '/voice/pick/3')).status).toBe(404);
  });

  it('does refuse to design while a job holds the graphics card', async () => {
    const answer = await call(deps(), 'POST', '/voice/design');
    expect(answer.status).toBe(409);
  });

  it('does give no narrator when narration is off', async () => {
    const d = deps();
    await addCandidate(1);
    await call(d, 'POST', '/voice/pick/1');
    const off = { ...DEFAULT_SETTINGS, narration: { enabled: false } };
    expect(narratorFor(off, jobsRoot())).toBeNull();
  });
});
