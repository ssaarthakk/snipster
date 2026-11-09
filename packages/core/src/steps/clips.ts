// The Twitch clips viewers made of this VOD: moments chat already found (Phase 13). Steps hold no
// credentials, so the daemon injects the Helix call.
import { join } from 'node:path';
import type { TwitchClips } from '@snipster/shared';
import { twitchVodId } from '../discovery/twitch.ts';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';

export type ClipsOfVod = (vodId: string) => Promise<TwitchClips>;

// Other sources (YouTube, a file) or no Twitch app get no clips, so the file always exists.
export function clipsStep(url: string, clipsOfVod?: ClipsOfVod): Step {
  return {
    name: 'clips',
    version: 1,
    params: { url },
    inputs: [],
    outputs: ['clips.json'],
    run: async (jobDir) => {
      const vodId = twitchVodId(url);
      const clips = vodId && clipsOfVod ? await clipsOfVod(vodId) : [];
      await writeJson(join(jobDir, 'clips.json'), clips);
    },
  };
}
