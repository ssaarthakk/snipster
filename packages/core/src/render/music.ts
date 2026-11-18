// The music bed of a Short (16b): its track looped from an offset, 18 dB under the stream, ducked
// 12 dB more under every word anyone says (the streamer's captions and the narrator's lines), faded
// in and out. Pure builders.
import type { MusicBed, RenderEdl, Span } from '@snipster/shared';
import { duckGain, narrationSpans, TO_48K } from './audio.ts';

const BELOW_STREAM_DB = 18;
const RAMP_S = 0.25;
// Words this close are one stretch of speech: the bed doesn't bob up between them.
const MERGE_GAP_S = 0.5;
// Keeps ffmpeg's per-frame volume expression short.
const MAX_SPANS = 40;
const FADE_IN_S = 0.6;
const FADE_OUT_S = 1.2;

// Closes the smallest gap until at most MAX_SPANS are left.
function capped(spans: Span[]): Span[] {
  const out = [...spans];
  while (out.length > MAX_SPANS) {
    const gaps = out.slice(1).map((s, i) => s.start - (out[i]?.end ?? 0));
    const i = gaps.indexOf(Math.min(...gaps));
    const [a, b] = [out[i], out[i + 1]];
    if (!a || !b) {
      break;
    }
    out.splice(i, 2, { start: a.start, end: Math.max(a.end, b.end) });
  }
  return out;
}

// Where someone speaks in the Short (output seconds), merged into stretches.
export function speechSpans(edl: RenderEdl): Span[] {
  const words = edl.captions.map(({ start, end }) => ({ start, end }));
  const spans = [...words, ...narrationSpans(edl.narration)].sort((a, b) => a.start - b.start);
  const merged: Span[] = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.start - last.end <= MERGE_GAP_S) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, span.end) };
    } else {
      merged.push(span);
    }
  }
  return capped(merged);
}

// From [acat] and input `index` (the track) to [abed]; null when a level is unknown (silence
// measures −inf), so the Short ships without a bed.
export function musicChains(
  edl: RenderEdl,
  bed: MusicBed,
  index: number,
  streamLufs: number,
): string[] | null {
  const gainDb = streamLufs - BELOW_STREAM_DB - bed.lufs;
  if (!Number.isFinite(gainDb)) {
    return null;
  }
  const spans = speechSpans(edl);
  const duck = spans.length ? `,volume='${duckGain(spans, RAMP_S, RAMP_S)}':eval=frame` : '';
  const fadeOut = Math.max(0, edl.durationS - FADE_OUT_S).toFixed(3);
  return [
    `[${index}:a]atrim=start=${bed.offsetS.toFixed(3)}:duration=${edl.durationS.toFixed(3)},` +
      `asetpts=PTS-STARTPTS,${TO_48K},volume=${gainDb.toFixed(2)}dB${duck},` +
      `afade=t=in:d=${FADE_IN_S},afade=t=out:st=${fadeOut}:d=${FADE_OUT_S}[amus]`,
    '[acat][amus]amix=inputs=2:normalize=0:duration=first[abed]',
  ];
}

// Measures a whole track once (the music step): loops are even, so its level is the bed's.
export const trackLoudnessArgs = (file: string) => [
  ...['-hide_banner', '-nostats', '-i', file],
  ...['-af', 'loudnorm=print_format=json', '-f', 'null', '-'],
];
