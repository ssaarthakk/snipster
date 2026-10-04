// Camera-cut detection with ffmpeg's scdet filter (ADR-0006: replaces PySceneDetect).
import { join } from 'node:path';
import type { Shots } from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';
import { shiftShots } from '../media/merge.ts';
import { readVideoIndex, type VideoMode, videoInputs } from '../media/video-index.ts';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';

// scdet scores frame differences 0–100; hard camera cuts in talk shows score well above 10.
const THRESHOLD = 10;
// Shorter "shots" are flashes or transitions, not camera angles.
const MIN_SHOT_S = 0.4;

// A small decode is enough to see cuts and is several times faster than full resolution.
const sceneArgs = (input: string) => [
  ...['-hide_banner', '-nostats', '-hwaccel', 'auto', '-i', input, '-an'],
  ...['-vf', `scale=320:-2,scdet=threshold=${THRESHOLD}`, '-f', 'null', '-'],
];

export function parseCuts(stderr: string): number[] {
  return [...stderr.matchAll(/lavfi\.scd\.time: (\d+(?:\.\d+)?)/g)].map((match) =>
    Number(match[1]),
  );
}

export function toShots(cuts: readonly number[], durationS: number): Shots {
  const starts = [0];
  for (const cut of [...cuts].sort((a, b) => a - b)) {
    const previous = starts.at(-1) ?? 0;
    if (cut - previous >= MIN_SHOT_S && durationS - cut >= MIN_SHOT_S) {
      starts.push(cut);
    }
  }
  return {
    shots: starts.map((start, index) => ({ index, start, end: starts[index + 1] ?? durationS })),
  };
}

// Each video file the job has (the whole source, or its downloaded sections), at source time.
export function shotsStep(ctx: WorkerContext, mode: VideoMode = 'full'): Step {
  return {
    name: 'shots',
    version: 1,
    params: { threshold: THRESHOLD, minShotS: MIN_SHOT_S },
    inputs: [...videoInputs(mode), 'probe.json'],
    outputs: ['shots.json'],
    run: async (jobDir) => {
      const { sections } = await readVideoIndex(jobDir);
      const shots: Shots['shots'] = [];
      for (const section of sections) {
        const result = await runChecked(ctx.run, 'ffmpeg', sceneArgs(section.file), {
          cwd: jobDir,
          timeoutMs: 60 * 60_000,
        });
        const local = toShots(parseCuts(result.stderr), section.end - section.start);
        shots.push(...shiftShots(local, section.start, shots.length));
      }
      await writeJson(join(jobDir, 'shots.json'), { shots });
    },
  };
}
