// How fast chat ran through the VOD (Phase 15): where viewers reacted. Like clips, steps hold no
// credentials, so the daemon injects the call that reads a VOD link's chat.
import { join } from 'node:path';
import { type Chat, NO_CHAT } from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';

// A VOD link's chat rate; NO_CHAT when its platform's chat can't be read.
export type ChatOfVod = (url: string) => Promise<Chat>;

// Without a reader (tests, the eval) there is no chat, so the file always exists.
export function chatStep(url: string, chatOfVod?: ChatOfVod): Step {
  return {
    name: 'chat',
    version: 1,
    params: { url },
    inputs: [],
    outputs: ['chat.json'],
    run: async (jobDir) => {
      await writeJson(join(jobDir, 'chat.json'), chatOfVod ? await chatOfVod(url) : NO_CHAT);
    },
  };
}
