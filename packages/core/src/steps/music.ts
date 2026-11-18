// Music (16b): gives each designed Short a bed, between narrate and render. Tracks the user dropped
// in the library folder win; without any, the worker's numpy loops (made once per PC), which no
// Content ID can claim. The track is copied into the job folder, so render and later review fixes
// never depend on the library.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { type MusicBed, ShortsSchema } from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runChecked } from '../proc.ts';
import { parseLoudness } from '../render/audio.ts';
import { trackLoudnessArgs } from '../render/music.ts';
import { runWorker, type WorkerContext } from '../worker.ts';

export const MUSIC_FILE = 'music.json';
const TRACKS = 'music';
// The worker's loops, apart from the user's own tracks.
const GENERATED = 'generated';
const AUDIO = /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i;
// A Short starts somewhere in the first minute of its looped track.
const OFFSET_RANGE_MS = 60_000;
const GENERATE_MS = 10 * 60_000;
const MEASURE_MS = 2 * 60_000;

const hashOf = (text: string) =>
  Number.parseInt(createHash('sha256').update(text).digest('hex').slice(0, 8), 16);

// Each Short's track and offset. A job's Shorts take the tracks in turn from a point its id picks,
// so two Shorts in a row never share one (given 2+ tracks).
// ponytail: across jobs a repeat is still possible; read the last posted Short's track if it shows.
export function pickBeds(tracks: readonly string[], jobId: string, nns: readonly string[]) {
  const first = hashOf(jobId);
  return nns.map((nn, i) => ({
    nn,
    track: tracks[(first + i) % tracks.length] ?? '',
    offsetS: (hashOf(`${jobId}/${nn}`) % OFFSET_RANGE_MS) / 1000,
  }));
}

async function tracksIn(dir: string): Promise<string[]> {
  if (!existsSync(dir)) {
    return [];
  }
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && AUDIO.test(e.name))
    .map((e) => join(dir, e.name))
    .sort();
}

// The user's tracks, else the loops (made now if missing).
async function libraryTracks(ctx: WorkerContext, library: string): Promise<string[]> {
  const own = await tracksIn(library);
  if (own.length) {
    return own;
  }
  const generated = join(library, GENERATED);
  if (!(await tracksIn(generated)).length) {
    ctx.log('music: making the music loops (once)');
    await mkdir(generated, { recursive: true });
    await runWorker(ctx, 'music', [generated], GENERATE_MS);
  }
  return tracksIn(generated);
}

// Copies the track into the job folder and measures its loudness.
async function jobTrack(ctx: WorkerContext, jobDir: string, track: string) {
  const file = `${TRACKS}/${basename(track)}`;
  await mkdir(join(jobDir, TRACKS), { recursive: true });
  await copyFile(track, join(jobDir, file));
  const { stderr } = await runChecked(ctx.run, 'ffmpeg', trackLoudnessArgs(file), {
    cwd: jobDir,
    timeoutMs: MEASURE_MS,
  });
  return { file, lufs: Number(parseLoudness(stderr).input_i) };
}

// `library` null (the eval, tests): no Short gets music.
export function musicStep(ctx: WorkerContext, library: string | null): Step {
  return {
    name: 'music',
    version: 1,
    params: { library },
    inputs: ['shorts/index.json'],
    outputs: [MUSIC_FILE],
    run: async (jobDir) => {
      const { shorts } = await readJson(join(jobDir, 'shorts', 'index.json'), ShortsSchema);
      const nns = shorts.filter((s) => s.error === null).map((s) => s.nn);
      const tracks = library && nns.length ? await libraryTracks(ctx, library) : [];
      const picks = tracks.length ? pickBeds(tracks, basename(jobDir), nns) : [];
      const measured = new Map<string, { file: string; lufs: number }>();
      const beds: Record<string, MusicBed> = {};
      for (const { nn, track, offsetS } of picks) {
        const copy = measured.get(track) ?? (await jobTrack(ctx, jobDir, track));
        measured.set(track, copy);
        beds[nn] = { ...copy, offsetS };
      }
      await writeJson(join(jobDir, MUSIC_FILE), { shorts: beds });
    },
  };
}
