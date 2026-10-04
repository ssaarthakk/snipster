// S1 for a link (Phase 9): only the stream's audio first (Twitch's Audio_Only or YouTube's best
// audio track, about 600 MB instead of 20 GB). Moments are found and designed from it; the video is
// fetched later, only around the designed Shorts (fetch-video).
import { rename } from 'node:fs/promises';
import { join } from 'node:path';
import type { Media } from '@snipster/shared';
import { z } from 'zod';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';
import { runChecked } from '../proc.ts';
import { AUDIO_SOURCE } from '../render/audio.ts';
import type { WorkerContext } from '../worker.ts';
import { download } from './fetch.ts';

// m4a without dynamic range compression first (YouTube), else the best audio (Twitch's Audio_Only),
// else the smallest format that has sound, even with video (wa*: plain wa is audio-only too).
const AUDIO_FORMAT = 'ba[ext=m4a][format_id!*=drc]/ba/wa*';

const DurationSchema = z.object({ format: z.object({ duration: z.string() }) });

async function durationOf(ctx: WorkerContext, path: string): Promise<number> {
  const args = ['-v', 'error', '-of', 'json', '-show_entries', 'format=duration', path];
  const { stdout } = await runChecked(ctx.run, 'ffprobe', args, { timeoutMs: 60_000 });
  return Number(DurationSchema.parse(JSON.parse(stdout)).format.duration);
}

export function fetchAudioStep(url: string, ctx: WorkerContext): Step {
  return {
    name: 'fetch-audio',
    version: 1,
    params: { url, format: AUDIO_FORMAT },
    inputs: [],
    outputs: [AUDIO_SOURCE, 'media.json'],
    run: async (jobDir) => {
      const output = 'source-audio.%(ext)s';
      const file = await download(ctx, url, jobDir, { format: AUDIO_FORMAT, output });
      // ffmpeg reads the container from the file itself, whatever its extension.
      await rename(file, join(jobDir, AUDIO_SOURCE));
      const media: Media = { durationS: await durationOf(ctx, join(jobDir, AUDIO_SOURCE)) };
      await writeJson(join(jobDir, 'media.json'), media);
    },
  };
}
