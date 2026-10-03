// One frame of a video at a chosen time, to draw a source's cam box on (product-plan §12). yt-dlp
// downloads only two seconds around that time, so a 6-hour VOD costs seconds, not an hour.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runChecked } from './proc.ts';
import { BOT_CHECK, MOBILE_WEB } from './steps/fetch.ts';
import type { WorkerContext } from './worker.ts';

const SECTION_S = 2;
const MINUTE = 60_000;

// Segmented (HLS) formats first: ffmpeg jumps straight to the time. On a single-file YouTube
// format it reads through a throttled multi-GB download instead and can take many minutes.
const FORMAT = 'bv*[protocol^=m3u8][height<=1080]/bv*[height<=1080]/b';

export const sectionArgs = (url: string, atS: number) => [
  ...['--download-sections', `*${atS}-${atS + SECTION_S}`, '-f', FORMAT],
  ...['--no-playlist', '--no-progress', '-o', 'section.%(ext)s'],
  ...['--print', 'after_move:filepath', url],
];

const frameJpegArgs = (input: string) => [
  ...['-v', 'error', '-y', '-i', input],
  ...['-frames:v', '1', '-q:v', '3', 'frame.jpg'],
];

export async function grabFrame(ctx: WorkerContext, url: string, atS: number): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'snipster-frame-'));
  try {
    const options = { cwd: dir, timeoutMs: 5 * MINUTE };
    const download = (extra: readonly string[] = []) =>
      runChecked(ctx.run, ctx.ytDlp, [...extra, ...sectionArgs(url, atS)], options);
    const result = await download().catch((error: unknown) => {
      if (BOT_CHECK.test(String(error))) {
        return download(MOBILE_WEB);
      }
      throw error;
    });
    const section = result.stdout.trim().split('\n').at(-1)?.trim() || 'section.mp4';
    await runChecked(ctx.run, 'ffmpeg', frameJpegArgs(section), options);
    return await readFile(join(dir, 'frame.jpg'));
  } finally {
    // A killed yt-dlp can hold the folder for a moment on Windows (EBUSY): retry, so a cleanup
    // error never hides the real one.
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
