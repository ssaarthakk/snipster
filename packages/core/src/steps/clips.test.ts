import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TwitchClipsSchema } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { readJson } from '../json-file.ts';
import { clipsStep } from './clips.ts';

const clip = { offsetS: 60, durationS: 30, views: 100, gameId: '32982' };
const VOD = 'https://www.twitch.tv/videos/2900000001';

async function clipsFor(withReader: boolean) {
  const dir = await mkdtemp(join(tmpdir(), 'snipster-clips-'));
  const asked: string[] = [];
  const clipsOfVod = async (url: string) => {
    asked.push(url);
    return [clip];
  };
  await clipsStep(VOD, withReader ? clipsOfVod : undefined).run(dir);
  return { clips: await readJson(join(dir, 'clips.json'), TwitchClipsSchema), asked };
}

describe('clipsStep', () => {
  it('saves the clips the reader finds for the VOD link', async () => {
    expect(await clipsFor(true)).toEqual({ clips: [clip], asked: [VOD] });
  });

  it('saves no clips without a reader', async () => {
    expect((await clipsFor(false)).clips).toEqual([]);
  });
});
