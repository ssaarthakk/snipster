// The facecam scan of one Short (part of S9 render): the worker looks for faces on the frame's edge
// tiles at full resolution, only inside the Short's source spans, so the whole stream is never
// scanned. Kept per Short and reused while its spans are the same (a review fix may change them).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { type CamScan, CamScanSchema } from '@snipster/shared';
import { readJson, writeJson } from '../json-file.ts';
import { runWorker, type WorkerContext } from '../worker.ts';

const TIMEOUT_MS = 20 * 60_000;

export async function scanCams(
  ctx: WorkerContext,
  jobDir: string,
  nn: string,
  spans: CamScan['spans'],
): Promise<CamScan['samples']> {
  const out = join(jobDir, 'shorts', `${nn}.cams.json`);
  if (existsSync(out)) {
    const saved = await readJson(out, CamScanSchema);
    if (JSON.stringify(saved.spans) === JSON.stringify(spans)) {
      return saved.samples;
    }
  }
  const input = join(jobDir, 'shorts', `${nn}.cam-spans.json`);
  await writeJson(input, { spans });
  await runWorker(ctx, 'camfind', [join(jobDir, 'source.mp4'), input, out], TIMEOUT_MS);
  return (await readJson(out, CamScanSchema)).samples;
}
