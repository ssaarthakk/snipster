// A job's video files (Phase 9): video/index.json for a link's job (only the stretches its Shorts
// can use), else the whole source.mp4 of a local file or the eval.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SourceInfoSchema, type VideoIndex, VideoIndexSchema } from '@snipster/shared';
import { readJson } from '../json-file.ts';
import { fullIndex } from './sections.ts';

export const VIDEO_INDEX = 'video/index.json';

export async function readVideoIndex(jobDir: string): Promise<VideoIndex> {
  const path = join(jobDir, VIDEO_INDEX);
  if (existsSync(path)) {
    return readJson(path, VideoIndexSchema);
  }
  const { durationS } = await readJson(join(jobDir, 'probe.json'), SourceInfoSchema);
  return fullIndex(durationS);
}

// How a job gets its video: the whole file (a local file, the eval), or only the stretches its
// Shorts can use (a link).
export type VideoMode = 'full' | 'sections';

// The files a step that reads video depends on, for its cache key.
export const videoInputs = (mode: VideoMode): string[] =>
  mode === 'full' ? ['source.mp4'] : [VIDEO_INDEX];
