// Audio chain of a Short (product-plan §6 S9): the same cuts from the job's audio, a few-ms fade on
// each piece so jump cuts don't click, then two-pass loudnorm to −14 LUFS. Pure builders.
import type { RenderEdl } from '@snipster/shared';
import { z } from 'zod';
import { ProcessError } from '../errors.ts';

const FADE_S = 0.008;
const TARGET = 'I=-14:TP=-1.5:LRA=11';

// Where a Short's sound comes from: the 48 kHz wav of a whole download (full mode), or a link's audio
// download, read directly with `prep` (resample, and denoise when it's noisy) instead of a 3 GB wav
// copy (Phase 10). Both share the transcript's timeline: zero is the first audio sample.
export type AudioSource = { readonly file: string; readonly prep: string | null };
export const WAV_48K: AudioSource = { file: 'audio_48k.wav', prep: null };
// A link's audio-only download (Phase 9).
export const AUDIO_SOURCE = 'source-audio.m4a';
// Read on its own timestamps (a gap becomes silence, as in audio.wav), at 48 kHz stereo.
export const TO_48K = 'aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo';

// afftdn accepts a noise floor between -80 and -20 dB.
const clampFloor = (db: number) => Math.min(-20, Math.max(-80, db));
// The denoise filter for a noisy recording (its measured noise floor).
export const denoiseFilter = (noiseFloorDb: number) => `afftdn=nf=${clampFloor(noiseFloorDb)}`;

// A link's sound: its audio download, denoised when the audio step measured it noisy.
export const linkAudio = (noiseFloorDb: number | null): AudioSource => ({
  file: AUDIO_SOURCE,
  prep: noiseFloorDb === null ? TO_48K : `${TO_48K},${denoiseFilter(noiseFloorDb)}`,
});

// Audio inputs follow the video inputs, so their stream index is offset by `first`.
export function audioInputArgs(edl: RenderEdl, audio: AudioSource = WAV_48K): string[] {
  return edl.inputs.flatMap((input) => [
    ...['-ss', input.srcStart.toFixed(3), '-t', (input.srcEnd - input.srcStart).toFixed(3)],
    ...['-i', audio.file],
  ]);
}

// Filter chains ending in [acat]: one trimmed, faded piece per EDL piece, concatenated.
export function audioChains(edl: RenderEdl, first: number, prep: string | null = null): string[] {
  const perInput = edl.inputs.map((_, i) => edl.pieces.filter((p) => p.input === i).length);
  const splits = perInput.flatMap((count, i) => {
    const outs = Array.from({ length: count }, (_, k) => `[a${i}_${k}]`).join('');
    return count ? [`[${first + i}:a]${prep ? `${prep},` : ''}asplit=${count}${outs}`] : [];
  });
  const used = perInput.map(() => 0);
  const pieces = edl.pieces.map((piece, n) => {
    const k = used[piece.input] ?? 0;
    used[piece.input] = k + 1;
    const base = edl.inputs[piece.input]?.srcStart ?? 0;
    const [start, end] = [piece.srcStart - base, piece.srcEnd - base];
    const fadeOut = Math.max(0, end - start - FADE_S).toFixed(3);
    return (
      `[a${piece.input}_${k}]atrim=start=${start.toFixed(3)}:end=${end.toFixed(3)},asetpts=PTS-STARTPTS,` +
      `afade=t=in:d=${FADE_S},afade=t=out:st=${fadeOut}:d=${FADE_S}[ap${n}]`
    );
  });
  const labels = edl.pieces.map((_, n) => `[ap${n}]`).join('');
  return [...splits, ...pieces, `${labels}concat=n=${edl.pieces.length}:v=0:a=1[acat]`];
}

// Pass 1: measure the loudness of the cut audio only (fast; no video decoding).
export const loudnessArgs = (edl: RenderEdl, audio: AudioSource = WAV_48K) => [
  ...['-hide_banner', '-nostats', ...audioInputArgs(edl, audio)],
  ...[
    '-filter_complex',
    [...audioChains(edl, 0, audio.prep), `[acat]loudnorm=${TARGET}:print_format=json[aout]`].join(
      ';',
    ),
  ],
  ...['-map', '[aout]', '-f', 'null', '-'],
];

const MeasuredSchema = z.object({
  input_i: z.string(),
  input_tp: z.string(),
  input_lra: z.string(),
  input_thresh: z.string(),
  target_offset: z.string(),
});
export type Loudness = z.infer<typeof MeasuredSchema>;

// loudnorm prints its JSON block last on stderr.
export function parseLoudness(stderr: string): Loudness {
  const [open, close] = [stderr.lastIndexOf('{'), stderr.lastIndexOf('}')];
  if (open < 0 || close < open) {
    throw new ProcessError(`loudnorm printed no measurement: ${stderr.slice(-300)}`);
  }
  return MeasuredSchema.parse(JSON.parse(stderr.slice(open, close + 1)));
}

// Pass 2 filter: normalize linearly with the measured values.
const loudnormFilter = (m: Loudness) =>
  `loudnorm=${TARGET}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}` +
  `:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`;

const FADE_OUT_S = 0.25;

// From [acat] to [aout]: a short fade-out so the Short never ends on a clipped syllable, then
// loudness normalization. (Swearing is masked in the captions only: the user rejected bleeps.)
export const finishChains = (edl: RenderEdl, loudness: Loudness): string[] => [
  `[acat]afade=t=out:st=${Math.max(0, edl.durationS - FADE_OUT_S).toFixed(3)}:d=${FADE_OUT_S},${loudnormFilter(loudness)}[aout]`,
];
