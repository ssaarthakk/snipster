// Per-sentence signals: loudness (ffmpeg ebur128), pace, speaker switches, expressions.
import { join } from 'node:path';
import { FacesSchema, TranscriptSchema } from '@snipster/shared';
import { computeSignals, type LoudnessSample } from '../analysis/signals.ts';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';

// 4800-sample frames at 48 kHz = one momentary loudness value every 0.1 s.
const loudnessArgs = [
  ...['-hide_banner', '-nostats', '-i', 'audio_48k.wav'],
  ...['-af', 'asetnsamples=n=4800,ebur128=metadata=1,ametadata=mode=print:key=lavfi.r128.M:file=-'],
  ...['-f', 'null', '-'],
];

// ametadata prints "frame:N pts:P pts_time:T" followed by "lavfi.r128.M=VALUE".
export function parseLoudness(stdout: string): LoudnessSample[] {
  const samples: LoudnessSample[] = [];
  let t: number | undefined;
  for (const line of stdout.split('\n')) {
    const time = /pts_time:(\d+(?:\.\d+)?)/.exec(line);
    const value = /^lavfi\.r128\.M=(-?\d+(?:\.\d+)?)/.exec(line.trim());
    if (time) {
      t = Number(time[1]);
    } else if (value && t !== undefined) {
      samples.push({ t, lufs: Number(value[1]) });
    }
  }
  return samples;
}

export function signalsStep(ctx: WorkerContext): Step {
  return {
    name: 'signals',
    version: 1,
    inputs: ['audio_48k.wav', 'transcript.json', 'faces.json'],
    outputs: ['signals.json'],
    run: async (jobDir) => {
      const result = await runChecked(ctx.run, 'ffmpeg', loudnessArgs, {
        cwd: jobDir,
        timeoutMs: 60 * 60_000,
      });
      const transcript = await readJson(join(jobDir, 'transcript.json'), TranscriptSchema);
      const faces = await readJson(join(jobDir, 'faces.json'), FacesSchema);
      const signals = computeSignals(transcript, parseLoudness(result.stdout), faces);
      await writeJson(join(jobDir, 'signals.json'), signals);
    },
  };
}
