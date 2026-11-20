// Per-sentence signals: loudness (ffmpeg ebur128), pace and speaker switches.
import { join } from 'node:path';
import { TranscriptSchema } from '@snipster/shared';
import { computeSignals, type LoudnessSample } from '../analysis/signals.ts';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import type { VideoMode } from '../media/video-index.ts';
import { runChecked } from '../proc.ts';
import { AUDIO_SOURCE, TO_48K, WAV_48K } from '../render/audio.ts';
import type { WorkerContext } from '../worker.ts';

// 4800-sample frames at 48 kHz = one momentary loudness value every 0.1 s.
const METER = 'asetnsamples=n=4800,ebur128=metadata=1,ametadata=mode=print:key=lavfi.r128.M:file=-';

// Full mode reads the 48 kHz wav; a link reads its audio download, resampled to 48 kHz (Phase 10).
export const loudnessArgs = (mode: VideoMode) => [
  ...['-hide_banner', '-nostats', '-i', mode === 'full' ? WAV_48K.file : AUDIO_SOURCE],
  ...['-af', mode === 'full' ? METER : `${TO_48K},${METER}`],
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

export function signalsStep(ctx: WorkerContext, mode: VideoMode = 'full'): Step {
  return {
    name: 'signals',
    // 2: no facial expressions (Phase 9: no video yet when moments are found). 3: peak loudness,
    // and silent sentences (Phase 17).
    version: 3,
    inputs: [mode === 'full' ? WAV_48K.file : AUDIO_SOURCE, 'transcript.json'],
    outputs: ['signals.json'],
    run: async (jobDir) => {
      const result = await runChecked(ctx.run, 'ffmpeg', loudnessArgs(mode), {
        cwd: jobDir,
        timeoutMs: 60 * 60_000,
      });
      const transcript = await readJson(join(jobDir, 'transcript.json'), TranscriptSchema);
      const signals = computeSignals(transcript, parseLoudness(result.stdout));
      await writeJson(join(jobDir, 'signals.json'), signals);
    },
  };
}
