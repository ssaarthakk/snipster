import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ChatSchema } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { readJson } from '../json-file.ts';
import { chatStep } from './chat.ts';

const VOD = 'https://kick.com/streamer/videos/903f5775-8dd3-47b2-bcfb-d2d018e677d7';

async function chatFor(withReader: boolean) {
  const dir = await mkdtemp(join(tmpdir(), 'snipster-chat-'));
  const asked: string[] = [];
  const chatOfVod = async (url: string) => {
    asked.push(url);
    return { rate: [1, 2, 3] };
  };
  await chatStep(VOD, withReader ? chatOfVod : undefined).run(dir);
  return { chat: await readJson(join(dir, 'chat.json'), ChatSchema), asked };
}

describe('chatStep', () => {
  it('does save the chat rate the reader finds for the VOD link', async () => {
    expect(await chatFor(true)).toEqual({ chat: { rate: [1, 2, 3] }, asked: [VOD] });
  });

  it('does save no chat when there is no reader', async () => {
    expect((await chatFor(false)).chat).toEqual({ rate: [] });
  });
});
