// How fast chat ran through the VOD (Phase 15): where viewers reacted. Like clips, steps hold no
// credentials, so the daemon injects the call that reads a VOD link's chat.
import { join } from 'node:path';
import { type Chat, NO_CHAT } from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';
import { type LiveCut, liveChat } from '../moments/live-cut.ts';

// A VOD link's chat rate; NO_CHAT when its platform's chat can't be read.
export type ChatOfVod = (url: string) => Promise<Chat>;

// Without a reader (tests, the eval) there is no chat, so the file always exists. A live cut's chat
// is the spike it was cut for (its file has no chat to read).
export function chatStep(url: string, chatOfVod?: ChatOfVod, live: LiveCut | null = null): Step {
  const read = async () => (chatOfVod ? chatOfVod(url) : NO_CHAT);
  return {
    name: 'chat',
    version: 1,
    params: { url, ...(live ? { live } : {}) },
    inputs: [],
    outputs: ['chat.json'],
    run: async (jobDir) => {
      await writeJson(join(jobDir, 'chat.json'), live ? liveChat(live) : await read());
    },
  };
}
