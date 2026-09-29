// The numbered, tagged transcript that discovery and ranking read (product-plan §6 S5):
//   [143] (12:09–12:15) SPEAKER_01: The first ten investors all said no. [LOUD]
//   [—] (12:15–12:22) no speech: cheering, 6 cuts
// Non-speech lines keep action-driven videos (stunts, reveals) visible to a text-only reader.
import type {
  AudioEvents,
  Sentence,
  SentenceRange,
  Shots,
  Signals,
  Transcript,
} from '@snipster/shared';

export type TagInputs = {
  readonly transcript: Transcript;
  readonly signals: Signals;
  readonly events: AudioEvents;
  readonly shots: Shots;
};

// Bump when the line format or a threshold changes: the Claude steps that read it then re-run.
export const TAGGER_VERSION = 1;

const LOUD_LU = 6;
const EXPRESSION = 0.6;
const EVENT_AFTER_S = 1.5;
const GAP_S = 3;
const FAST_CUTS_MIN = 2;

export function clock(seconds: number): string {
  const total = Math.floor(seconds);
  const pad = (n: number) => String(n).padStart(2, '0');
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function median(values: readonly number[]): number | null {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

const cutsBetween = (shots: Shots, start: number, end: number) =>
  shots.shots.filter((shot) => shot.start > start && shot.start < end).length;

// Each event is tagged once: on the sentence it starts in, or the one it follows closely
// (laughter comes right after the joke).
function eventTagsBySentence(inputs: TagInputs): Map<number, string[]> {
  const tags = new Map<number, string[]>();
  for (const event of inputs.events.events) {
    const { sentences } = inputs.transcript;
    const sentence =
      sentences.find((s) => event.start >= s.start && event.start <= s.end) ??
      sentences.findLast((s) => event.start > s.end && event.start <= s.end + EVENT_AFTER_S);
    if (sentence) {
      const tag = `[${event.label.toUpperCase()} ${(event.end - event.start).toFixed(1)}s]`;
      tags.set(sentence.index, [...(tags.get(sentence.index) ?? []), tag]);
    }
  }
  return tags;
}

function gapLine(inputs: TagInputs, start: number, end: number): string {
  const labels = new Set(
    inputs.events.events.filter((e) => e.start < end && e.end > start).map((e) => e.label),
  );
  const cuts = cutsBetween(inputs.shots, start, end);
  const details = [...labels, ...(cuts ? [`${cuts} cuts`] : [])];
  return `[—] (${clock(start)}–${clock(end)}) no speech${details.length ? `: ${details.join(', ')}` : ''}`;
}

type Context = {
  readonly inputs: TagInputs;
  readonly names: ReadonlyMap<string, string>;
  readonly signals: ReadonlyMap<number, Signals['sentences'][number]>;
  readonly loudAt: number;
  readonly events: ReadonlyMap<number, string[]>;
};

function tags(ctx: Context, s: Sentence): string[] {
  const signal = ctx.signals.get(s.index);
  const loud = signal?.loudnessLufs != null && signal.loudnessLufs >= ctx.loudAt;
  const fastCuts =
    cutsBetween(ctx.inputs.shots, s.start, s.end) >= Math.max(FAST_CUTS_MIN, s.end - s.start);
  return [
    ...(loud ? ['[LOUD]'] : []),
    ...(ctx.events.get(s.index) ?? []),
    ...((signal?.smile ?? 0) >= EXPRESSION ? ['[SMILE]'] : []),
    ...((signal?.surprise ?? 0) >= EXPRESSION ? ['[SURPRISE-FACE]'] : []),
    ...(fastCuts ? ['[FAST-CUTS]'] : []),
    ...(s.lowConfidence ? ['[LOW-CONF]'] : []),
  ];
}

// With `withWords`, every word carries its index ("money{2214}") for edits at word level.
function sentenceLine(ctx: Context, s: Sentence, withWords: boolean): string {
  const name = ctx.names.get(s.speaker);
  const speaker = name ? `${name} (${s.speaker})` : s.speaker;
  const words = ctx.inputs.transcript.words.slice(s.firstWord, s.lastWord + 1);
  const said = withWords ? words.map((w) => `${w.text}{${w.index}}`).join(' ') : s.text;
  const text = `[${s.index}] (${clock(s.start)}–${clock(s.end)}) ${speaker}: ${said}`;
  return [text, ...tags(ctx, s)].join(' ');
}

function rangeLines(ctx: Context, { from, to }: SentenceRange, withWords = false): string[] {
  const sentences = ctx.inputs.transcript.sentences.slice(from, to + 1);
  return sentences.flatMap((s, i) => {
    const previous = sentences[i - 1];
    const gap = previous && s.start - previous.end >= GAP_S;
    return [
      ...(gap ? [gapLine(ctx.inputs, previous.end, s.start)] : []),
      sentenceLine(ctx, s, withWords),
    ];
  });
}

function fullLines(ctx: Context): string[] {
  const { sentences } = ctx.inputs.transcript;
  const first = sentences[0];
  const last = sentences.at(-1);
  if (!first || !last) {
    return [];
  }
  const videoEnd = ctx.inputs.shots.shots.at(-1)?.end ?? last.end;
  return [
    ...(first.start >= GAP_S ? [gapLine(ctx.inputs, 0, first.start)] : []),
    ...rangeLines(ctx, { from: 0, to: sentences.length - 1 }),
    ...(videoEnd - last.end >= GAP_S ? [gapLine(ctx.inputs, last.end, videoEnd)] : []),
  ];
}

export function tagger(inputs: TagInputs, names: ReadonlyMap<string, string> = new Map()) {
  const loudness = inputs.signals.sentences.flatMap((s) => s.loudnessLufs ?? []);
  const ctx: Context = {
    inputs,
    names,
    signals: new Map(inputs.signals.sentences.map((s) => [s.index, s])),
    loudAt: (median(loudness) ?? Number.POSITIVE_INFINITY) + LOUD_LU,
    events: eventTagsBySentence(inputs),
  };
  return {
    range: (range: SentenceRange) => rangeLines(ctx, range).join('\n'),
    wordRange: (range: SentenceRange) => rangeLines(ctx, range, true).join('\n'),
    full: () => fullLines(ctx).join('\n'),
  };
}
