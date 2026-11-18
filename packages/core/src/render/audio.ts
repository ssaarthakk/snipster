// Audio chain of a Short (product-plan §6 S9): the same cuts from the job's audio, a few-ms fade on
// each piece so jump cuts don't click, the narrator over the ducked stream (16a), then two-pass
// loudnorm to −14 LUFS. Pure builders.
import type { RenderEdl, Span } from '@snipster/shared';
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

// Audio inputs follow the video inputs, so their stream index is offset by `first`. The narration
// clips come last.
export function audioInputArgs(edl: RenderEdl, audio: AudioSource = WAV_48K): string[] {
  return [
    ...edl.inputs.flatMap((input) => [
      ...['-ss', input.srcStart.toFixed(3), '-t', (input.srcEnd - input.srcStart).toFixed(3)],
      ...['-i', audio.file],
    ]),
    ...edl.narration.flatMap((line) => ['-i', line.file]),
  ];
}

// lasttake's voice chain: tame the sibilants, then even the level.
const VOICE = 'deesser=i=0.4:m=0.5:f=0.5,acompressor=threshold=-20dB:ratio=2:attack=5:release=100';
// The stream drops 12 dB under the narrator, in 60 ms, and comes back over 400 ms after.
const DUCK_GAIN = 0.251;
const DUCK_IN_S = 0.06;
const DUCK_OUT_S = 0.4;

// A gain over the Short's time: 1, down to DUCK_GAIN (−12 dB) under each span, ramping `inS` before
// it starts and `outS` after it ends. Spans must not be empty.
export function duckGain(spans: readonly Span[], inS: number, outS: number): string {
  const under = spans.map(({ start, end }) => {
    const down = `clip((t-${Math.max(0, start - inS).toFixed(3)})/${inS},0,1)`;
    const up = `clip((${(end + outS).toFixed(3)}-t)/${outS},0,1)`;
    return `min(${down},${up})`;
  });
  const amount = under.reduce((rest, span) => `max(${span},${rest})`);
  return `1-${(1 - DUCK_GAIN).toFixed(3)}*(${amount})`;
}

export const narrationSpans = (narration: RenderEdl['narration']): Span[] =>
  narration.map(({ start, durationS }) => ({ start, end: start + durationS }));

// From [astream] to [acat]: each clip cleaned and delayed to its start, laid over the ducked stream.
function narrationChains(edl: RenderEdl, first: number): string[] {
  const voices = edl.narration.map(
    (line, i) =>
      `[${first + i}:a]${TO_48K},${VOICE},adelay=${Math.round(line.start * 1000)}:all=1[nv${i}]`,
  );
  const labels = edl.narration.map((_, i) => `[nv${i}]`).join('');
  return [
    ...voices,
    `${labels}amix=inputs=${edl.narration.length}:normalize=0[narr]`,
    `[astream]volume='${duckGain(narrationSpans(edl.narration), DUCK_IN_S, DUCK_OUT_S)}':eval=frame[aduck]`,
    '[aduck][narr]amix=inputs=2:normalize=0:duration=first[acat]',
  ];
}

// Filter chains ending in [acat]: one trimmed, faded piece per EDL piece, concatenated, and the
// narration over them. `clean`: also the cut stream alone at that label (the clean copy, 16e).
export function audioChains(
  edl: RenderEdl,
  first: number,
  prep: string | null = null,
  clean: string | null = null,
): string[] {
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
      `afade=t=in:d=${FADE_S},afade=t=out:st=${fadeOut}:d=${FADE_S}` +
      // A guess's freeze is silent (the narrator asks in it).
      `${piece.freezeS ? `,apad=pad_dur=${piece.freezeS.toFixed(3)}` : ''}[ap${n}]`
    );
  });
  const labels = edl.pieces.map((_, n) => `[ap${n}]`).join('');
  const narrated = edl.narration.length > 0;
  const concat = `${labels}concat=n=${edl.pieces.length}:v=0:a=1`;
  const stream = narrated ? '[astream]' : '[acat]';
  return [
    ...splits,
    ...pieces,
    ...(clean ? [`${concat}[araw]`, `[araw]asplit=2${stream}[${clean}]`] : [`${concat}${stream}`]),
    ...(narrated ? narrationChains(edl, first + edl.inputs.length) : []),
  ];
}

// Pass 1: measure the loudness of the cut audio only (fast; no video decoding). The music bed is left
// out: render sets it from this level, and at −18 dB it adds under 0.1 LU.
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

// From [acat] (or [abed], with music) to [aout]: a short fade-out so the Short never ends on a
// clipped syllable, then loudness normalization. (Swearing is masked in the captions only: the user
// rejected bleeps.)
export const finishChains = (edl: RenderEdl, loudness: Loudness, from = 'acat'): string[] => [
  `[${from}]afade=t=out:st=${Math.max(0, edl.durationS - FADE_OUT_S).toFixed(3)}:d=${FADE_OUT_S},${loudnormFilter(loudness)}[aout]`,
];
