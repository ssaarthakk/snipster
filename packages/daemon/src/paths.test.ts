import { join } from 'node:path';
import { jobIdFor } from '@snipster/core';
import { describe, expect, it } from 'vitest';
import { dataDir, evalJobDirOf, jobDirOf } from './paths.ts';

describe('job folders', () => {
  it('keeps the eval’s jobs apart from the app’s, even for the same video', () => {
    const url = 'https://www.twitch.tv/videos/2882100152';
    expect(evalJobDirOf(url)).not.toBe(jobDirOf(url));
    expect(evalJobDirOf(url)).toBe(join(dataDir(), 'jobs', 'eval', jobIdFor(url)));
  });
});
