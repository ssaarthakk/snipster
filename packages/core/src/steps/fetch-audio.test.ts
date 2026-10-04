import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Runner, RunResult } from '../proc.ts';
import { AUDIO_SOURCE } from '../render/audio.ts';
import { fetchAudioStep } from './fetch-audio.ts';
import { stepContext } from './test-job.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

// yt-dlp writes the audio (Twitch's Audio_Only is an .mp4); ffprobe reports its length.
function tools(jobDir: string, failFirst = '') {
  const calls: string[][] = [];
  const run: Runner = async (command, args): Promise<RunResult> => {
    calls.push([command, ...args]);
    if (command === 'yt-dlp') {
      if (failFirst && calls.filter((c) => c[0] === 'yt-dlp').length === 1) {
        return { code: 1, stdout: '', stderr: failFirst };
      }
      writeFileSync(join(jobDir, 'source-audio.mp4'), 'audio');
      return { code: 0, stdout: `${join(jobDir, 'source-audio.mp4')}\n`, stderr: '' };
    }
    return { code: 0, stdout: JSON.stringify({ format: { duration: '19583.317' } }), stderr: '' };
  };
  return { run, calls };
}

function jobDir() {
  const dir = mkdtempSync(join(tmpdir(), 'snipster-audio-'));
  dirs.push(dir);
  return dir;
}

describe('fetchAudioStep', () => {
  it('downloads only the audio and records the stream’s length', async () => {
    const dir = jobDir();
    const { run, calls } = tools(dir);
    await fetchAudioStep('https://www.twitch.tv/videos/1', stepContext(run)).run(dir);
    const ytDlp = calls.find((c) => c[0] === 'yt-dlp') ?? [];
    // wa* (not wa): the smallest format with sound, even one with video, when there is no audio-only.
    expect(ytDlp[ytDlp.indexOf('-f') + 1]).toBe('ba[ext=m4a][format_id!*=drc]/ba/wa*');
    expect(ytDlp).toContain('!is_live');
    // A download piece briefly locked by antivirus failed a night's job (2026-10-04).
    expect(ytDlp[ytDlp.indexOf('--file-access-retries') + 1]).toBe('20');
    expect(existsSync(join(dir, AUDIO_SOURCE))).toBe(true);
    expect(JSON.parse(readFileSync(join(dir, 'media.json'), 'utf8'))).toEqual({
      durationS: 19583.317,
    });
  });

  it('retries with YouTube’s mobile client after the bot check', async () => {
    const dir = jobDir();
    const { run, calls } = tools(dir, "Sign in to confirm you're not a bot");
    await fetchAudioStep('https://www.youtube.com/watch?v=x', stepContext(run)).run(dir);
    const retries = calls.filter((c) => c[0] === 'yt-dlp');
    expect(retries).toHaveLength(2);
    expect(retries[1]).toContain('youtube:player_client=mweb');
  });
});
