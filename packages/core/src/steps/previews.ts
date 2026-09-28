// Eval previews: a plain 16:9 cut of each merged candidate, for you to judge (product-plan §13).
// Not the product render (Phase 3): no reframing, captions or audio chain.
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { MergedSchema, type Span } from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';

// Sentence times are word edges; a little air keeps first and last syllables whole.
const PAD_S = 0.25;

export const previewFile = (id: string) => `previews/${id}.mp4`;

export function previewArgs(spans: readonly Span[], output: string): string[] {
  const inputs = spans.flatMap((span) => {
    const srcStart = Math.max(0, span.start - PAD_S);
    const length = span.end + PAD_S - srcStart;
    return ['-ss', srcStart.toFixed(3), '-t', length.toFixed(3), '-i', 'source.mp4'];
  });
  const streams = spans.map((_, i) => `[${i}:v:0][${i}:a:0]`).join('');
  return [
    ...['-y', '-hide_banner', '-loglevel', 'error'],
    ...inputs,
    ...['-filter_complex', `${streams}concat=n=${spans.length}:v=1:a=1[c][a];[c]scale=-2:720[v]`],
    ...['-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26'],
    ...['-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', output],
  ];
}

export function previewsStep(ctx: WorkerContext): Step {
  return {
    name: 'previews',
    version: 1,
    inputs: ['source.mp4', 'merged.json'],
    outputs: ['previews/index.json'],
    run: async (jobDir) => {
      const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
      await rm(join(jobDir, 'previews'), { recursive: true, force: true });
      await mkdir(join(jobDir, 'previews'));
      for (const candidate of candidates) {
        const args = previewArgs(candidate.spans, previewFile(candidate.id));
        await runChecked(ctx.run, 'ffmpeg', args, { cwd: jobDir, timeoutMs: 10 * 60_000 });
      }
      await writeJson(
        join(jobDir, 'previews', 'index.json'),
        candidates.map((c) => c.id),
      );
    },
  };
}
