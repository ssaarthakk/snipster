// The judge's audience benchmark (Phase 5 plan amendment): our judge scores a clip channel's real
// Short blind, exactly as it scores ours, so its verdicts can be compared with real views.
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { AsrOutputSchema, type Reference, SourceInfoSchema } from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runChecked } from '../proc.ts';
import { captionFrameTimes, contactSheetArgs, frameArgs } from '../review/sheets.ts';
import type { WorkerContext } from '../worker.ts';
import { freshLog, promptParams } from './discover.ts';
import { askJudge } from './judge.ts';
import { installFont } from './shorts.ts';

export const BENCHMARK_FILE = 'benchmark.json';
const IMAGES = 'benchmark';

// The images the judge sees of our Shorts, from the reference's own video: a contact sheet, the
// first frame, and 4 evenly spaced frames (its caption timing is unknown).
async function referenceImages(ctx: WorkerContext, jobDir: string, durationS: number) {
  await rm(join(jobDir, IMAGES), { recursive: true, force: true });
  await mkdir(join(jobDir, IMAGES), { recursive: true });
  await installFont(jobDir);
  const frames = captionFrameTimes([], durationS).map((t, i) =>
    frameArgs('source.mp4', t, `${IMAGES}/frame-${i + 1}.jpg`),
  );
  const all = [
    contactSheetArgs('source.mp4', durationS, `${IMAGES}/sheet.jpg`),
    frameArgs('source.mp4', 0.1, `${IMAGES}/first.jpg`),
    ...frames,
  ];
  for (const args of all) {
    await runChecked(ctx.run, 'ffmpeg', args, { cwd: jobDir, timeoutMs: 5 * 60_000 });
  }
}

export function benchmarkJudgeStep(ctx: WorkerContext, reference: Reference): Step {
  return {
    name: 'benchmark-judge',
    version: 1,
    // The judge's prompts, so a judge change re-scores the benchmark; never the views.
    params: { ...promptParams(['judge-system', 'judge']), title: reference.title },
    inputs: ['source.mp4', 'probe.json', 'asr.json'],
    outputs: [BENCHMARK_FILE],
    run: async (jobDir) => {
      const { durationS } = await readJson(join(jobDir, 'probe.json'), SourceInfoSchema);
      const asr = await readJson(join(jobDir, 'asr.json'), AsrOutputSchema);
      await referenceImages(ctx, jobDir, durationS);
      const judgement = await askJudge(ctx, {
        video: '(a clip channel Short)',
        channel: reference.channel,
        durationS,
        title: reference.title,
        hookText: null,
        description: '(none)',
        spoken: asr.words.map((w) => w.text).join(' ') || '(no speech)',
        imagesDir: join(jobDir, IMAGES),
        logPath: await freshLog(jobDir, 'benchmark-judge'),
      });
      await writeJson(join(jobDir, BENCHMARK_FILE), judgement);
    },
  };
}
