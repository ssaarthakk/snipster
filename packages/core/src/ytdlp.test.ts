import { describe, expect, it, vi } from 'vitest';
import { RateLimitError } from './errors.ts';
import { fakeHttp, jsonFixture, reply } from './fake-http.ts';
import type { Runner, RunResult } from './proc.ts';
import { lastLine, runYtDlp, updateYtDlp } from './ytdlp.ts';

const ok = (stdout = ''): RunResult => ({ code: 0, stdout, stderr: '' });
const failed = (stderr: string): RunResult => ({ code: 1, stdout: '', stderr });

// yt-dlp as a script: downloads fail `failures` times (with `stderr`); updates always work.
function ytDlp(failures: number, stderr = 'ERROR: HTTP Error 403') {
  const calls: string[][] = [];
  let left = failures;
  const run: Runner = async (_command, args) => {
    calls.push([...args]);
    if (args[0] === '-U' || args[0] === '--update-to') {
      return ok('Updated yt-dlp');
    }
    left -= 1;
    return left >= 0 ? failed(stderr) : ok('C:/job/video/00.mp4\n');
  };
  const ctx = { run, ytDlp: 'yt-dlp', log: () => {} };
  return { ctx, calls };
}

const download = (ctx: ReturnType<typeof ytDlp>['ctx']) =>
  runYtDlp(ctx, ['--download-sections', '*0-10', 'https://v/1'], { timeoutMs: 1000 });

const kinds = (calls: string[][]) =>
  calls.map((c) => (c[0] === '-U' ? 'update' : c[0] === '--update-to' ? `to ${c[1]}` : 'download'));

describe('runYtDlp', () => {
  it('updates yt-dlp and tries again when a download fails', async () => {
    const { ctx, calls } = ytDlp(1);
    expect(lastLine((await download(ctx)).stdout)).toBe('C:/job/video/00.mp4');
    expect(kinds(calls)).toEqual(['download', 'update', 'download']);
  });

  it('moves to the nightly build when the updated stable one still fails', async () => {
    const { ctx, calls } = ytDlp(2);
    await download(ctx);
    expect(kinds(calls)).toEqual(['download', 'update', 'download', 'to nightly', 'download']);
  });

  it('gives up with the last error after the nightly build fails too', async () => {
    const { ctx } = ytDlp(3, 'ERROR: Video unavailable');
    await expect(download(ctx)).rejects.toThrow('Video unavailable');
  });

  it('gives up at once on a timeout or a video no update can bring back', async () => {
    for (const stderr of ['timed out after 240 min', 'ERROR: [youtube] x: Video unavailable']) {
      const { ctx, calls } = ytDlp(1, stderr);
      await expect(download(ctx)).rejects.toThrow();
      expect(kinds(calls)).toEqual(['download']);
    }
  });

  it('waits and tries again, without an update, when the connection drops', async () => {
    vi.useFakeTimers();
    const stderr = 'ERROR: [twitch:vod] 1: Connection to usher.ttvnw.net timed out.';
    const { ctx, calls } = ytDlp(2, stderr);
    const done = download(ctx);
    await vi.advanceTimersByTimeAsync(30_000 + 120_000);
    expect(lastLine((await done).stdout)).toBe('C:/job/video/00.mp4');
    expect(kinds(calls)).toEqual(['download', 'download', 'download']);
    vi.useRealTimers();
  });

  it('stops at once without an update when YouTube answers 429', async () => {
    const stderr =
      'WARNING: [youtube] x: Unable to download webpage: HTTP Error 429: Too Many Requests';
    const { ctx, calls } = ytDlp(1, stderr);
    await expect(download(ctx)).rejects.toBeInstanceOf(RateLimitError);
    expect(kinds(calls)).toEqual(['download']);
  });

  it('keeps the download’s own error when the update itself fails', async () => {
    const { ctx } = ytDlp(3, 'ERROR: HTTP Error 403');
    const run = ctx.run;
    const failingUpdate = {
      ...ctx,
      run: (async (command, args, options) =>
        args[0] === '-U' || args[0] === '--update-to'
          ? Promise.reject(new Error('update timed out'))
          : run(command, args, options)) as typeof run,
    };
    await expect(download(failingUpdate)).rejects.toThrow('HTTP Error 403');
  });

  it('answers YouTube’s bot check with its mobile client, not an update', async () => {
    const { ctx, calls } = ytDlp(1, "ERROR: Sign in to confirm you're not a bot");
    await download(ctx);
    expect(kinds(calls)).toEqual(['download', 'download']);
    expect(calls[1]).toContain('youtube:player_client=mweb');
  });

  it('does retry with ffmpeg’s downloader, not an update, when the playlist has a late init fragment', async () => {
    const stderr = 'ERROR: Initialization fragment found after media fragments, unable to download';
    const { ctx, calls } = ytDlp(1, stderr);
    await download(ctx);
    expect(kinds(calls)).toEqual(['download', 'download']);
    expect(calls[1]?.slice(0, 2)).toEqual(['--downloader', 'ffmpeg']);
  });

  it('does give up, without an update, when ffmpeg’s downloader fails too', async () => {
    const stderr = 'ERROR: Initialization fragment found after media fragments, unable to download';
    const { ctx, calls } = ytDlp(2, stderr);
    await expect(download(ctx)).rejects.toThrow('Initialization fragment');
    expect(kinds(calls)).toEqual(['download', 'download']);
  });

  it('does update and try again when the mobile client fails too', async () => {
    const { ctx, calls } = ytDlp(2, "ERROR: Sign in to confirm you're not a bot");
    await download(ctx);
    expect(kinds(calls)).toEqual(['download', 'download', 'update', 'download']);
  });

  it('does give up at once, without an update, when the VOD is gone', async () => {
    const stderr = 'ERROR: [kick:vod] x: NOT_FOUND: Requested resource not found';
    const { ctx, calls } = ytDlp(1, stderr);
    await expect(download(ctx)).rejects.toThrow('NOT_FOUND');
    expect(kinds(calls)).toEqual(['download']);
  });

  it('runs one update at a time when several downloads fail together', async () => {
    const { ctx, calls } = ytDlp(3);
    await Promise.all([download(ctx), download(ctx), download(ctx)]);
    expect(kinds(calls).filter((k) => k === 'update')).toHaveLength(1);
  });
});

describe('updateYtDlp', () => {
  it('goes back to the newest stable build every day, so a nightly build lasts a day at most', async () => {
    const { ctx, calls } = ytDlp(0);
    await updateYtDlp(ctx);
    expect(calls).toEqual([['--update-to', 'stable@latest']]);
  });
});

describe('runYtDlp on a Kick VOD', () => {
  const VOD = 'https://kick.com/streamer/videos/903f5775-8dd3-47b2-bcfb-d2d018e677d7';
  const HLS = 'https://stream.kick.com/abc/ivs/v1/1/xyz/2026/11/11/20/00/abc/media/hls/master.m3u8';

  it('does read the VOD from its HLS link, since yt-dlp’s kick:vod is broken', async () => {
    const { ctx, calls } = ytDlp(0);
    const { http, requests } = fakeHttp(() => jsonFixture('kick/video.json'));
    await runYtDlp({ ...ctx, http }, ['--dump-single-json', VOD], { timeoutMs: 1000 });
    expect(calls).toEqual([['--dump-single-json', HLS]]);
    expect(requests[0]?.url.pathname).toBe('/api/v1/video/903f5775-8dd3-47b2-bcfb-d2d018e677d7');
  });

  it('does keep the VOD page when Kick’s video API fails', async () => {
    const { ctx, calls } = ytDlp(0);
    const { http } = fakeHttp(() => reply('', 404));
    await runYtDlp({ ...ctx, http }, ['--dump-single-json', VOD], { timeoutMs: 1000 });
    expect(calls).toEqual([['--dump-single-json', VOD]]);
  });
});
