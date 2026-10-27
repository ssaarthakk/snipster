// Self-improving framing (plan part E): a source without a cam box learns one from a finished job.
// It is the cam area the framing director named for the longest time across the Shorts the safety
// check cleared. Grid answers are whole cells, so equal answers are equal areas.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { type Area, type CamBox, FramingFileSchema, gateOf } from '@snipster/shared';
import { readJson } from '../json-file.ts';
import { latestShorts } from '../steps/shorts.ts';
import { framingFile } from './director.ts';

export async function learnedCam(jobDir: string): Promise<CamBox | null> {
  const cleared = ((await latestShorts(jobDir)) ?? []).filter(
    (s) => s.error === null && gateOf(s.judge) === 'cleared',
  );
  const seconds = new Map<string, { readonly cam: Area; readonly s: number }>();
  for (const { nn } of cleared) {
    const file = join(jobDir, framingFile(nn));
    if (!existsSync(file)) {
      continue;
    }
    for (const scene of (await readJson(file, FramingFileSchema)).scenes) {
      if (scene.cam) {
        const key = JSON.stringify(scene.cam);
        const s = (seconds.get(key)?.s ?? 0) + scene.srcEnd - scene.srcStart;
        seconds.set(key, { cam: scene.cam, s });
      }
    }
  }
  const [best] = [...seconds.values()].sort((a, b) => b.s - a.s);
  // ponytail: the director only runs where the face scan found no cam, so the box is taken as a
  // VTuber avatar (the scan is skipped for it); a streamer whose webcam the scan missed gets the
  // same fixed panel, which you can redraw in Sources.
  return best ? { ...best.cam, avatar: true } : null;
}
