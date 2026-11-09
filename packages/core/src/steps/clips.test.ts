import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TwitchClipsSchema } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { readJson } from '../json-file.ts';
import { clipsStep } from './clips.ts';

const clip = { offsetS: 60, durationS: 30, views: 100, gameId: '32982' };

async function clipsFor(url: string, withTwitch = true) {
  const dir = await mkdtemp(join(tmpdir(), 'snipster-clips-'));
  const asked: string[] = [];
  const clipsOfVod = async (vodId: string) => {
    asked.push(vodId);
    return [clip];
  };
  await clipsStep(url, withTwitch ? clipsOfVod : undefined).run(dir);
  return { clips: await readJson(join(dir, 'clips.json'), TwitchClipsSchema), asked };
}

describe('clipsStep', () => {
  it('saves the clips of a Twitch VOD', async () => {
    expect(await clipsFor('https://www.twitch.tv/videos/2900000001')).toEqual({
      clips: [clip],
      asked: ['2900000001'],
    });
  });

  it('saves no clips for other sources or without a Twitch app', async () => {
    expect((await clipsFor('https://www.youtube.com/watch?v=abc')).clips).toEqual([]);
    expect((await clipsFor('https://www.twitch.tv/videos/1', false)).clips).toEqual([]);
  });
});
