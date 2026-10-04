// S2 audio: 16 kHz mono for transcription, 48 kHz for the final clips (product-plan §6 S2).
import { join } from 'node:path';
import type { AudioInfo } from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';
import type { VideoMode } from '../media/video-index.ts';
import { runChecked } from '../proc.ts';
import { AUDIO_SOURCE, denoiseFilter, WAV_48K } from '../render/audio.ts';
import type { WorkerContext } from '../worker.ts';

// Above this noise floor the recording is audibly noisy; below it, denoising only removes detail
// from clean studio audio (ADR-0006).
const NOISY_FLOOR_DB = -50;
const MINUTE = 60_000;

// A link's audio is laid out on its own timestamps, so a gap in the download becomes silence: Shorts
// later read it by timestamp, and the transcript's times must match (Phase 10).
const transcriptionAudioArgs = (mode: VideoMode) => [
  ...['-y', '-i', mode === 'full' ? 'source.mp4' : AUDIO_SOURCE, '-vn'],
  ...(mode === 'full' ? [] : ['-af', 'aresample=async=1:first_pts=0']),
  ...['-ac', '1', '-ar', '16000', 'audio.wav'],
];

const noiseFloorArgs = (input: string) => [
  ...['-hide_banner', '-nostats', '-i', input, '-vn'],
  ...['-af', 'astats=measure_perchannel=none:measure_overall=Noise_floor', '-f', 'null', '-'],
];

export const clipAudioArgs = (noiseFloorDb: number | null) => [
  ...['-y', '-i', 'source.mp4', '-vn', '-ac', '2', '-ar', '48000'],
  ...(noiseFloorDb === null ? [] : ['-af', denoiseFilter(noiseFloorDb)]),
  WAV_48K.file,
];

// astats reports "Noise floor dB: -63.2" (or "-inf" for digital silence) in its Overall section.
export function parseNoiseFloor(stderr: string): number {
  const values = [...stderr.matchAll(/Noise floor dB: (-?inf|-?\d+(?:\.\d+)?)/g)];
  const last = values.at(-1)?.[1];
  if (last === undefined) {
    throw new Error('ffmpeg astats did not report a noise floor');
  }
  return last.endsWith('inf') ? -120 : Number(last);
}

// Full mode reads the downloaded video and also writes the 48 kHz wav Shorts take their sound from.
// A link (sections mode) reads its audio download, which Shorts read directly (Phase 10): no 3 GB
// wav copy of a long stream.
export function audioStep(ctx: WorkerContext, mode: VideoMode = 'full'): Step {
  const input = mode === 'full' ? 'source.mp4' : AUDIO_SOURCE;
  return {
    name: 'audio',
    version: 1,
    params: { noisyFloorDb: NOISY_FLOOR_DB },
    inputs: [input],
    outputs:
      mode === 'full' ? ['audio.wav', 'audio_48k.wav', 'audio.json'] : ['audio.wav', 'audio.json'],
    run: async (jobDir) => {
      const options = { cwd: jobDir, timeoutMs: 30 * MINUTE };
      await runChecked(ctx.run, 'ffmpeg', transcriptionAudioArgs(mode), options);
      const floor = parseNoiseFloor(
        (await runChecked(ctx.run, 'ffmpeg', noiseFloorArgs(input), options)).stderr,
      );
      const denoised = floor > NOISY_FLOOR_DB;
      if (mode === 'full') {
        await runChecked(ctx.run, 'ffmpeg', clipAudioArgs(denoised ? floor : null), options);
      }
      const info: AudioInfo = { noiseFloorDb: floor, denoised };
      await writeJson(join(jobDir, 'audio.json'), info);
    },
  };
}
