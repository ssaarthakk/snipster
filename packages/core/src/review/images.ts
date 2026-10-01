// Renders the review images of one finished Short into shorts/review/NN/ (see sheets.ts). The
// folder always holds the images of the latest render, so the judge sees the reviewed version.
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { RenderEdl } from '@snipster/shared';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';
import { captionFrameTimes, contactSheetArgs, frameArgs } from './sheets.ts';

export const reviewDir = (nn: string) => `shorts/review/${nn}`;

// Returns the images' absolute paths, in the order Claude should look at them.
export async function reviewImages(
  ctx: WorkerContext,
  jobDir: string,
  nn: string,
  edl: RenderEdl,
): Promise<string[]> {
  const dir = reviewDir(nn);
  await rm(join(jobDir, dir), { recursive: true, force: true });
  await mkdir(join(jobDir, dir), { recursive: true });
  const video = `shorts/${nn}.mp4`;
  const captionTimes = captionFrameTimes(edl.captions, edl.durationS);
  const images: [string, string[]][] = [
    ['sheet.jpg', contactSheetArgs(video, edl.durationS, `${dir}/sheet.jpg`)],
    ['first.jpg', frameArgs(video, 0.1, `${dir}/first.jpg`)],
    ...captionTimes.map((t, i): [string, string[]] => {
      const name = `caption-${i + 1}.jpg`;
      return [name, frameArgs(video, t, `${dir}/${name}`)];
    }),
  ];
  for (const [, args] of images) {
    await runChecked(ctx.run, 'ffmpeg', args, { cwd: jobDir, timeoutMs: 5 * 60_000 });
  }
  return images.map(([name]) => join(jobDir, dir, name));
}
