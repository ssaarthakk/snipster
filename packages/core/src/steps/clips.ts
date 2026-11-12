// The clips viewers made of this VOD: moments chat already found (Phase 13; Kick in Phase 14).
// Steps hold no credentials, so the daemon injects the call that reads a VOD link's clips.
import { join } from 'node:path';
import type { TwitchClips } from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';

// A Twitch or Kick VOD link's clips; [] for any other link.
export type ClipsOfVod = (url: string) => Promise<TwitchClips>;

// Without a reader (tests, the eval) there are no clips, so the file always exists.
export function clipsStep(url: string, clipsOfVod?: ClipsOfVod): Step {
  return {
    name: 'clips',
    version: 1,
    params: { url },
    inputs: [],
    outputs: ['clips.json'],
    run: async (jobDir) => {
      const clips = clipsOfVod ? await clipsOfVod(url) : [];
      await writeJson(join(jobDir, 'clips.json'), clips);
    },
  };
}
