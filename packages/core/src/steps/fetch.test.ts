import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Runner, RunResult } from '../proc.ts';
import { encodeArgs, fetchStep, parseDownloadProgress, parseProbe } from './fetch.ts';

// ffprobe output recorded from synthetic clips (ffmpeg 8.1.2): CFR, and the same clip made VFR.
// `channels`: 0 is what a recording reports when its audio stream is declared but holds no sound
// (a live recording whose audio input died).
const probe = (avg: string, channels = 2) =>
  JSON.stringify({
    streams: [
      { codec_type: 'video', width: 1280, height: 720, r_frame_rate: '30/1', avg_frame_rate: avg },
      { codec_type: 'audio', channels, r_frame_rate: '0/0', avg_frame_rate: '0/0' },
    ],
    format: { duration: '30.728000' },
  });

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'snipster-fetch-'));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Answers each tool call from a script; records every call.
function scripted(
  answer: (command: string, args: readonly string[], onLine?: (line: string) => void) => RunResult,
) {
  const calls: string[] = [];
  const fractions: (number | null)[] = [];
  const run: Runner = async (command, args, options) => {
    calls.push(`${command} ${args.join(' ')}`);
    return answer(command, args, options?.onLine);
  };
  return {
    run,
    calls,
    fractions,
    log: () => undefined,
    progress: (fraction: number | null) => {
      fractions.push(fraction);
    },
    workerDir: 'worker',
    ytDlp: 'yt-dlp',
  };
}

const ok = (stdout = ''): RunResult => ({ code: 0, stdout, stderr: '' });

describe('parseProbe', () => {
  it('reads size, fps and duration of a constant frame rate source', () => {
    expect(parseProbe(probe('30/1'))).toEqual({
      durationS: 30.728,
      width: 1280,
      height: 720,
      fps: 30,
      reencodeReason: null,
    });
  });

  it('detects a variable frame rate source', () => {
    expect(parseProbe(probe('27630/1279')).reencodeReason).toBe('variable frame rate');
  });

  it('does refuse a source whose audio stream holds no sound', () => {
    expect(() => parseProbe(probe('30/1', 0))).toThrow('The source has no audio track');
  });

  it('does refuse a source with no audio stream at all', () => {
    const silent = JSON.parse(probe('30/1'));
    silent.streams.pop();
    expect(() => parseProbe(JSON.stringify(silent))).toThrow('The source has no audio track');
  });

  it('re-encodes a rotated phone video so frames are stored upright', () => {
    const rotated = JSON.parse(probe('30/1'));
    rotated.streams[0].side_data_list = [{ rotation: 90 }];
    expect(parseProbe(JSON.stringify(rotated)).reencodeReason).toBe('rotated video');
  });
});

describe('fetchStep', () => {
  it('remuxes a local constant frame rate file without re-encoding', async () => {
    const dir = tempDir();
    const file = join(dir, 'talk.mp4');
    writeFileSync(file, 'video');
    const ctx = scripted((command) => ok(command === 'ffprobe' ? probe('30/1') : ''));
    const step = await fetchStep(file, ctx);
    await step.run(dir);

    expect(ctx.calls.some((call) => call.includes('-c copy'))).toBe(true);
    // Moving the index to the front rewrites the whole file; only web playback needs it.
    expect(ctx.calls.some((call) => call.includes('faststart'))).toBe(false);
    expect(JSON.parse(readFileSync(join(dir, 'probe.json'), 'utf8'))).toMatchObject({
      fps: 30,
      reencoded: false,
    });
  });

  it('re-encodes a variable frame rate source to 30 fps, falling back to libx264', async () => {
    const dir = tempDir();
    const file = join(dir, 'phone.mp4');
    writeFileSync(file, 'video');
    const ctx = scripted((command, args) => {
      if (command === 'ffprobe') {
        return ok(probe(String(args.at(-1)).includes('source.mp4') ? '30/1' : '27630/1279'));
      }
      return args.includes('h264_nvenc') ? { code: 1, stdout: '', stderr: 'no NVENC' } : ok();
    });
    await (await fetchStep(file, ctx)).run(dir);
    expect(
      ctx.calls.filter((call) => call.startsWith('ffmpeg')).map((c) => c.includes('libx264')),
    ).toEqual([false, true]);
    expect(JSON.parse(readFileSync(join(dir, 'probe.json'), 'utf8')).reencoded).toBe(true);
  });

  it('updates yt-dlp and retries once when a download fails', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'download.mp4'), 'video');
    let downloads = 0;
    const ctx = scripted((command, args) => {
      if (command === 'yt-dlp' && args[0] !== '-U') {
        downloads += 1;
        return downloads === 1 ? { code: 1, stdout: '', stderr: 'HTTP 403' } : ok('download.mp4\n');
      }
      return ok(command === 'ffprobe' ? probe('30/1') : '');
    });
    await (await fetchStep('https://youtu.be/abc', ctx)).run(dir);
    expect(
      ctx.calls.filter((call) => call.startsWith('yt-dlp')).map((c) => c.split(' ')[1]),
    ).toEqual(['-f', '-U', '-f']);
  });

  it('retries with the mobile web client when YouTube asks to confirm it is not a bot', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'download.mp4'), 'video');
    const ctx = scripted((command, args) => {
      if (command === 'yt-dlp') {
        return args.includes('youtube:player_client=mweb')
          ? ok('download.mp4\n')
          : { code: 1, stdout: '', stderr: 'ERROR: Sign in to confirm you’re not a bot.' };
      }
      return ok(command === 'ffprobe' ? probe('30/1') : '');
    });
    await (await fetchStep('https://www.youtube.com/shorts/abc', ctx)).run(dir);
    expect(ctx.calls.filter((call) => call.startsWith('yt-dlp'))).toHaveLength(2);
  });

  it('skips a stream that is still live and says so', async () => {
    // yt-dlp exits 0 and prints nothing when --match-filter rejects a live stream.
    const ctx = scripted(() => ok(''));
    const step = await fetchStep('https://www.twitch.tv/videos/1', ctx);
    await expect(step.run(tempDir())).rejects.toThrow('may still be live');
    expect(ctx.calls[0]).toContain('--match-filter !is_live');
  });

  it('renames a downloaded mp4 to source.mp4 instead of copying it', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'download.mp4'), 'video');
    const ctx = scripted((command) => {
      if (command === 'yt-dlp') {
        return ok('download.mp4\n');
      }
      return ok(command === 'ffprobe' ? probe('30/1') : '');
    });
    await (await fetchStep('https://www.twitch.tv/videos/1', ctx)).run(dir);
    expect(ctx.calls.some((call) => call.startsWith('ffmpeg'))).toBe(false);
    expect(readFileSync(join(dir, 'source.mp4'), 'utf8')).toBe('video');
    expect(existsSync(join(dir, 'download.mp4'))).toBe(false);
  });

  it('downloads again when a resumed download comes out longer than the stream', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'download.mp4.part'), 'saved before an interruption');
    let downloads = 0;
    const ctx = scripted((command, args) => {
      if (command === 'yt-dlp') {
        downloads += 1;
        rmSync(join(dir, 'download.mp4.part'), { force: true });
        writeFileSync(join(dir, 'download.mp4'), `video ${downloads}`);
        return ok('26632\ndownload.mp4\n');
      }
      // The first file holds 5.3 h saved before an interruption plus the whole 7.4 h again.
      if (args.includes('format=duration') && downloads === 1) {
        return ok(JSON.stringify({ format: { duration: '45562.261333' } }));
      }
      return ok(probe('30/1'));
    });
    await (await fetchStep('https://www.twitch.tv/videos/1', ctx)).run(dir);
    expect(downloads).toBe(2);
    expect(readFileSync(join(dir, 'source.mp4'), 'utf8')).toBe('video 2');
  });

  it('does keep a fresh download that runs a minute past the listed duration', async () => {
    const dir = tempDir();
    let downloads = 0;
    const ctx = scripted((command, args) => {
      if (command === 'yt-dlp') {
        downloads += 1;
        writeFileSync(join(dir, 'download.mp4'), 'video');
        return ok('16860\ndownload.mp4\n');
      }
      // A Twitch VOD listed at 4 h 41 min whose audio honestly ran 4 h 42 min (2026-11-19).
      if (args.includes('format=duration')) {
        return ok(JSON.stringify({ format: { duration: '16925' } }));
      }
      return ok(probe('30/1'));
    });
    await (await fetchStep('https://www.twitch.tv/videos/1', ctx)).run(dir);
    expect(downloads).toBe(1);
  });

  it('reports the download’s progress from yt-dlp’s progress lines', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'download.mp4'), 'video');
    const ctx = scripted((command, _args, onLine) => {
      if (command === 'yt-dlp') {
        onLine?.('snipster-progress 2000000000 NA 8000000000.0 1500');
        onLine?.('download.mp4');
        return ok('snipster-progress 2000000000 NA 8000000000.0 1500\ndownload.mp4\n');
      }
      return ok(command === 'ffprobe' ? probe('30/1') : '');
    });
    await (await fetchStep('https://www.twitch.tv/videos/1', ctx)).run(dir);
    expect(ctx.fractions).toEqual([0.25]);
    expect(ctx.calls[0]).toContain('--progress-template');
  });

  it('keys the cache on the URL, or on the local file path, size and time', async () => {
    const dir = tempDir();
    const file = join(dir, 'a.mp4');
    writeFileSync(file, 'x');
    const ctx = scripted(() => ok());
    expect((await fetchStep('https://youtu.be/abc', ctx)).params).toEqual({
      stamp: 'https://youtu.be/abc',
    });
    expect(JSON.stringify((await fetchStep(file, ctx)).params)).toContain('a.mp4|1|');
  });
});

describe('parseDownloadProgress', () => {
  it('reads bytes done of the total (or yt-dlp’s estimate) and the time left', () => {
    expect(parseDownloadProgress('snipster-progress 2000000000 NA 8000000000.0 1500')).toEqual({
      fraction: 0.25,
      detail: '2.0 of 8.0 GB, about 25 min left',
    });
    expect(parseDownloadProgress('snipster-progress 500000000 1000000000 NA NA')).toEqual({
      fraction: 0.5,
      detail: '0.5 of 1.0 GB',
    });
  });

  it('ignores other lines and progress without a size', () => {
    expect(parseDownloadProgress('download.mp4')).toBeNull();
    expect(parseDownloadProgress('snipster-progress 100 NA NA NA')).toBeNull();
  });
});

describe('encodeArgs', () => {
  it('does force constant 30 fps output when the source is slower than 50 fps', () => {
    expect(encodeArgs('in.mp4', 'libx264', 29.97).join(' ')).toContain('-fps_mode cfr -r 30');
  });

  it('does keep 60 fps when the source is 60 fps', () => {
    expect(encodeArgs('in.mp4', 'libx264', 59.94).join(' ')).toContain('-fps_mode cfr -r 60');
  });
});
