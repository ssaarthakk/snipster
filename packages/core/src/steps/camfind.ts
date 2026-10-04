// The facecam scan of one Short (part of S9 render): the worker looks for faces on the frame's edge
// tiles at full resolution, only inside the Short's source spans, so the whole stream is never
// scanned. Kept per Short and reused while its spans are the same (a review fix may change them).
// Phase 9: the spans are read from the downloaded section that holds them.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { type CamScan, CamScanSchema } from '@snipster/shared';
import { readJson, writeJson } from '../json-file.ts';
import { locate, ms } from '../media/sections.ts';
import { readVideoIndex } from '../media/video-index.ts';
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
  // All of a Short's spans are in one video file (its design window); the worker reads file time.
  const { sections } = await readVideoIndex(jobDir);
  const video = locate(
    sections,
    Math.min(...spans.map((s) => s.start)),
    Math.max(...spans.map((s) => s.end)),
  );
  const shift = video.sectionStart;
  const input = join(jobDir, 'shorts', `${nn}.cam-spans.json`);
  const local = spans.map((s) => ({ start: ms(s.start - shift), end: ms(s.end - shift) }));
  await writeJson(input, { spans: local });
  await runWorker(ctx, 'camfind', [join(jobDir, video.file), input, out], TIMEOUT_MS);
  const found = await readJson(out, CamScanSchema);
  const samples = found.samples.map((sample) => ({ ...sample, t: ms(sample.t + shift) }));
  await writeJson(out, { spans, samples });
  return samples;
}
