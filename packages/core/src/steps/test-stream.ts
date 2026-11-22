// Test helper for steps that download video sections: yt-dlp, ffprobe and ffmpeg (the process
// boundary), simulating one stream whose sections line up with audio.wav by their sound.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALIGN_RATE } from '../media/align.ts';
import type { Runner, RunResult } from '../proc.ts';

// The stream's audio at any sample: repeatable noise, so a piece can be found in it.
const noiseAt = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43_758.5453;
  return x - Math.floor(x) - 0.5;
};
const pcm = (fromS: number, seconds: number) =>
  Buffer.from(
    Int16Array.from({ length: Math.round(seconds * ALIGN_RATE) }, (_, k) =>
      Math.round(noiseAt(Math.round(fromS * ALIGN_RATE) + k) * 20_000),
    ).buffer,
  );

export const arg = (args: readonly string[], flag: string) => args[args.indexOf(flag) + 1] ?? '';
// A section starts this much before the time asked for (it is cut at a keyframe).
export const EARLY_S = 0.4;

type Options = {
  readonly vfr?: boolean;
  readonly unrelated?: boolean;
  // The section's first seconds are silent (a muted stretch); later its sound is the stream's.
  readonly silentStart?: boolean;
  // yt-dlp fails for the section asked to start here.
  readonly failAt?: number;
  // yt-dlp ends the section early but still succeeds.
  readonly cutShort?: boolean;
};

const done = (stdout = ''): RunResult => ({ code: 0, stdout, stderr: '' });

// ffprobe's answer for a section: 60 fps, or variable (nominal 30, average 25).
const probed = (vfr: boolean, cutShort: boolean) => {
  const video = { codec_type: 'video', width: 1920, height: 1080 };
  const rates = vfr
    ? { r_frame_rate: '30/1', avg_frame_rate: '25/1' }
    : { r_frame_rate: '60/1', avg_frame_rate: '60/1' };
  const duration = cutShort ? '120.0' : '300.4';
  const streams = [
    { ...video, ...rates },
    { codec_type: 'audio', channels: 2 },
  ];
  return done(JSON.stringify({ streams, format: { duration } }));
};

export function stream(jobDir: string, options: Options = {}) {
  const { vfr = false, unrelated = false, silentStart = false, failAt, cutShort = false } = options;
  const asked = new Map<string, number>();
  const calls: string[][] = [];
  const download = (args: readonly string[]) => {
    const from = Number(arg(args, '--download-sections').slice(1).split('-')[0]);
    if (from === failAt) {
      return { code: 1, stdout: '', stderr: 'ERROR: unable to download' };
    }
    const file = join(jobDir, arg(args, '-o').replace('%(ext)s', 'mp4'));
    writeFileSync(file, 'video');
    asked.set(file, from);
    return done(`${file}\n`);
  };
  const ffmpeg = (args: readonly string[]) => {
    const out = args.at(-1) ?? '';
    const input = join(jobDir, arg(args, '-i'));
    if (!args.includes('s16le')) {
      writeFileSync(join(jobDir, out), 'video');
      return done();
    }
    const seconds = Number(arg(args, '-t'));
    const into = args.includes('-ss') ? Number(arg(args, '-ss')) : 0;
    if (input.endsWith('audio.wav')) {
      writeFileSync(out, pcm(into, seconds));
    } else if (silentStart && into === 0) {
      writeFileSync(out, Buffer.alloc(Math.round(seconds * ALIGN_RATE) * 2));
    } else {
      writeFileSync(
        out,
        pcm((asked.get(input) ?? 0) - EARLY_S + into + (unrelated ? 777 : 0), seconds),
      );
    }
    return done();
  };
  const run: Runner = async (command, args) => {
    calls.push([command, ...args]);
    if (command === 'yt-dlp') {
      return args.includes('--download-sections') ? download(args) : done('Updated yt-dlp');
    }
    return command === 'ffprobe' ? probed(vfr, cutShort) : ffmpeg(args);
  };
  return { run, calls };
}
