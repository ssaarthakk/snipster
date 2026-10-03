import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { grabFrame, sectionArgs } from './frame.ts';
import type { Runner } from './proc.ts';

describe('sectionArgs', () => {
  it('downloads only two seconds of the video, starting at the chosen time', () => {
    const args = sectionArgs('https://www.twitch.tv/videos/1', 600);
    expect(args.join(' ')).toContain('--download-sections *600-602');
    expect(args).toContain('--no-playlist');
    expect(args.at(-1)).toBe('https://www.twitch.tv/videos/1');
  });

  it('prefers a segmented (HLS) format, which seeks straight to the time', () => {
    // A single-file YouTube format made ffmpeg crawl through a throttled 4 GB file (2026-10-03).
    const args = sectionArgs('https://www.youtube.com/watch?v=x', 1800);
    expect(args[args.indexOf('-f') + 1]?.startsWith('bv*[protocol^=m3u8]')).toBe(true);
  });
});

// yt-dlp "downloads" section.mp4 and ffmpeg "writes" frame.jpg into the working folder.
function tools(botCheckFirst: boolean) {
  const calls: string[] = [];
  const run: Runner = async (command, args, options) => {
    calls.push(`${command} ${args.join(' ')}`);
    const cwd = String(options?.cwd);
    if (command === 'yt-dlp') {
      if (botCheckFirst && !args.includes('youtube:player_client=mweb')) {
        return { code: 1, stdout: '', stderr: "Sign in to confirm you're not a bot" };
      }
      writeFileSync(join(cwd, 'section.mp4'), 'video');
      return { code: 0, stdout: 'section.mp4\n', stderr: '' };
    }
    writeFileSync(join(cwd, 'frame.jpg'), 'jpeg');
    return { code: 0, stdout: '', stderr: '' };
  };
  return { ctx: { run, workerDir: 'w', ytDlp: 'yt-dlp', log: () => {} }, calls };
}

describe('grabFrame', () => {
  it('returns the first frame of the downloaded section', async () => {
    const { ctx, calls } = tools(false);
    expect(String(await grabFrame(ctx, 'https://youtu.be/x', 30))).toBe('jpeg');
    expect(calls.map((c) => c.split(' ')[0])).toEqual(['yt-dlp', 'ffmpeg']);
  });

  it("retries with YouTube's mobile web client when the bot check blocks it", async () => {
    const { ctx, calls } = tools(true);
    expect(String(await grabFrame(ctx, 'https://youtu.be/x', 30))).toBe('jpeg');
    expect(calls.filter((c) => c.startsWith('yt-dlp'))).toHaveLength(2);
  });
});
