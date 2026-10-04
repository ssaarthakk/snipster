// S2 audio: 16 kHz mono for transcription, 48 kHz for the final clips (product-plan §6 S2).
import { join } from 'node:path';
import type { AudioInfo } from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';

// Above this noise floor the recording is audibly noisy; below it, denoising only removes detail
// from clean studio audio (ADR-0006).
const NOISY_FLOOR_DB = -50;
// afftdn accepts a noise floor between -80 and -20 dB.
const clampFloor = (db: number) => Math.min(-20, Math.max(-80, db));
const MINUTE = 60_000;

const transcriptionAudioArgs = (input: string) => [
  ...['-y', '-i', input, '-vn', '-ac', '1', '-ar', '16000', 'audio.wav'],
];

const noiseFloorArgs = (input: string) => [
  ...['-hide_banner', '-nostats', '-i', input, '-vn'],
  ...['-af', 'astats=measure_perchannel=none:measure_overall=Noise_floor', '-f', 'null', '-'],
];

export const clipAudioArgs = (noiseFloorDb: number | null, input = 'source.mp4') => [
  ...['-y', '-i', input, '-vn', '-ac', '2', '-ar', '48000'],
  ...(noiseFloorDb === null ? [] : ['-af', `afftdn=nf=${clampFloor(noiseFloorDb)}`]),
  'audio_48k.wav',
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

// `input`: the downloaded video (full mode), or a link's audio-only download (Phase 9).
export function audioStep(ctx: WorkerContext, input = 'source.mp4'): Step {
  return {
    name: 'audio',
    version: 1,
    params: { noisyFloorDb: NOISY_FLOOR_DB },
    inputs: [input],
    outputs: ['audio.wav', 'audio_48k.wav', 'audio.json'],
    run: async (jobDir) => {
      const options = { cwd: jobDir, timeoutMs: 30 * MINUTE };
      await runChecked(ctx.run, 'ffmpeg', transcriptionAudioArgs(input), options);
      const floor = parseNoiseFloor(
        (await runChecked(ctx.run, 'ffmpeg', noiseFloorArgs(input), options)).stderr,
      );
      const denoised = floor > NOISY_FLOOR_DB;
      await runChecked(ctx.run, 'ffmpeg', clipAudioArgs(denoised ? floor : null, input), options);
      const info: AudioInfo = { noiseFloorDb: floor, denoised };
      await writeJson(join(jobDir, 'audio.json'), info);
    },
  };
}
