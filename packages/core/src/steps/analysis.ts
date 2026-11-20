// S3–S4: worker ML steps and the pure analysis built on their output (product-plan §6 S3, S4).
import { join } from 'node:path';
import {
  AsrOutputSchema,
  AudioScoresSchema,
  DiarizationOutputSchema,
  FacesSchema,
  type FaceTrack,
  MediaSchema,
  ShotsSchema,
  TranscriptSchema,
} from '@snipster/shared';
import { toAudioEvents } from '../analysis/audio-events.ts';
import { mapSpeakers } from '../analysis/speakers.ts';
import { buildTranscript } from '../analysis/transcript.ts';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { shiftFaces } from '../media/merge.ts';
import { ms } from '../media/sections.ts';
import { readVideoIndex, VIDEO_INDEX, type VideoMode } from '../media/video-index.ts';
import { runWorker, type WorkerContext } from '../worker.ts';

const HOUR = 60 * 60_000;

// A worker subcommand reading job files and writing one output file.
function workerStep(ctx: WorkerContext, command: string, inputs: string[], output: string): Step {
  return {
    name: command,
    version: 1,
    inputs,
    outputs: [output],
    run: (jobDir) =>
      runWorker(
        ctx,
        command,
        [...inputs, output].map((file) => join(jobDir, file)),
        // A 5.6 h stream took 2.5–4 h to transcribe. The worker keeps each finished 30-minute
        // chunk, so a run cut short (a timeout, a restart) goes on where it stopped.
        command === 'transcribe' ? 12 * HOUR : 3 * HOUR,
      ),
  };
}

export const transcribeStep = (ctx: WorkerContext): Step => ({
  ...workerStep(ctx, 'transcribe', ['audio.wav'], 'asr.json'),
  // 2: the language is a vote over the first chunk, not its first 30 s (intro music came out "ja").
  // 3: the vote's windows span the whole stream (a 3D live's opening songs still voted "ja").
  // 4: always English; the vote still said "ja"/"zh" for 4 English streams (worker/asr.py).
  version: 4,
});

export const diarizeStep = (ctx: WorkerContext) =>
  workerStep(ctx, 'diarize', ['audio.wav'], 'diarization.json');

export const facesStep = (ctx: WorkerContext, mode: VideoMode = 'full') =>
  mode === 'full'
    ? workerStep(ctx, 'faces', ['source.mp4', 'shots.json'], 'faces.json')
    : sectionFacesStep(ctx);

// Phase 9: the face pass on each downloaded section (with that section's shots), merged at source
// time.
function sectionFacesStep(ctx: WorkerContext): Step {
  return {
    name: 'faces',
    version: 1,
    inputs: [VIDEO_INDEX, 'shots.json'],
    outputs: ['faces.json'],
    run: async (jobDir) => {
      const { sections } = await readVideoIndex(jobDir);
      const { shots } = await readJson(join(jobDir, 'shots.json'), ShotsSchema);
      const tracks: FaceTrack[] = [];
      let fps = 0;
      for (const [index, section] of sections.entries()) {
        const mine = shots.filter((s) => s.start >= section.start && s.start < section.end);
        const firstShot = mine[0]?.index ?? 0;
        const local = mine.map((s) => ({
          index: s.index - firstShot,
          start: ms(s.start - section.start),
          end: ms(s.end - section.start),
        }));
        const base = join(jobDir, section.file.replace(/\.mp4$/, ''));
        await writeJson(`${base}.shots.json`, { shots: local });
        const paths = [join(jobDir, section.file), `${base}.shots.json`, `${base}.faces.json`];
        await runWorker(ctx, 'faces', paths, 3 * HOUR);
        const faces = await readJson(`${base}.faces.json`, FacesSchema);
        fps = faces.fps;
        tracks.push(...shiftFaces(faces, { start: section.start, firstShot, section: index }));
      }
      await writeJson(join(jobDir, 'faces.json'), { fps, tracks });
    },
  };
}

export function transcriptStep(mode: VideoMode): Step {
  // The source's length, for the silence after the last word: a link knows it from its audio
  // (media.json), a local file or full download from its probe. Both have `durationS`.
  const lengthFile = mode === 'full' ? 'probe.json' : 'media.json';
  return {
    name: 'transcript',
    // 2: run-on sentences over 15 s are split at their best pause. 3: silence as ticks (Phase 17).
    version: 3,
    inputs: ['asr.json', 'diarization.json', lengthFile],
    outputs: ['transcript.json'],
    run: async (jobDir) => {
      const asr = await readJson(join(jobDir, 'asr.json'), AsrOutputSchema);
      const { turns } = await readJson(join(jobDir, 'diarization.json'), DiarizationOutputSchema);
      const { durationS } = await readJson(join(jobDir, lengthFile), MediaSchema);
      await writeJson(join(jobDir, 'transcript.json'), buildTranscript(asr, turns, durationS));
    },
  };
}

export const speakersStep: Step = {
  name: 'speakers',
  // 2: uncontrasted mappings (one speaker in the shot) get low confidence.
  version: 2,
  inputs: ['transcript.json', 'faces.json'],
  outputs: ['speakers.json'],
  run: async (jobDir) => {
    const { words } = await readJson(join(jobDir, 'transcript.json'), TranscriptSchema);
    const { tracks } = await readJson(join(jobDir, 'faces.json'), FacesSchema);
    await writeJson(join(jobDir, 'speakers.json'), mapSpeakers(words, tracks));
  },
};

export function audioEventsStep(ctx: WorkerContext): Step {
  const scores = workerStep(ctx, 'audio-events', ['audio.wav'], 'audio_scores.json');
  return {
    ...scores,
    // 2: screaming, gasp, explosion, crowd and crying classes (action and reaction videos).
    // 3: siren and crash classes (game streams, Phase 13).
    version: 3,
    outputs: ['audio_scores.json', 'audio_events.json'],
    run: async (jobDir) => {
      await scores.run(jobDir);
      const raw = await readJson(join(jobDir, 'audio_scores.json'), AudioScoresSchema);
      await writeJson(join(jobDir, 'audio_events.json'), toAudioEvents(raw));
    },
  };
}
