// The numbered, tagged transcript that discovery and ranking read (product-plan §6 S5):
//   [143] (12:09–12:15) SPEAKER_01: The first ten investors all said no. [LOUD]
//   [—] (12:15–12:22) no speech: cheering
// Non-speech lines keep action-driven videos (stunts, reveals) visible to a text-only reader. Tags come
// from the audio, the VOD's clips and its chat (Phase 9, 13, 15): moments are found before any video
// is downloaded.
import {
  type AudioEvents,
  type Chat,
  GAME_EVENT_LEAD_S,
  GAME_EVENTS,
  type Sentence,
  type SentenceRange,
  type Signals,
  type Transcript,
  type TwitchClips,
} from '@snipster/shared';
import { chatSpikes, spikeSpan } from './chat-spikes.ts';

export type TagInputs = {
  readonly transcript: Transcript;
  readonly signals: Signals;
  readonly events: AudioEvents;
  readonly clips: TwitchClips;
  readonly chat: Chat;
};

// Bump when the line format or a threshold changes: the Claude steps that read it then re-run.
// 2: no expression or cut tags (Phase 9). 3: [CLIPPED] tags, and game sounds on the sentence after
// them (Phase 13). 4: [CHAT ×n] tags (Phase 15).
export const TAGGER_VERSION = 4;

const LOUD_LU = 6;
const EVENT_AFTER_S = 1.5;
const GAP_S = 3;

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

type Event = AudioEvents['events'][number];

// A game sound causes the reaction after it, so one ending up to 3 s before a sentence is that
// sentence's; null for any other event.
function causedSentence(sentences: readonly Sentence[], event: Event): Sentence | null {
  const next = sentences.find((s) => s.start > event.start);
  const near = next !== undefined && next.start - event.end <= GAME_EVENT_LEAD_S;
  return near && GAME_EVENTS.includes(event.label) ? next : null;
}

// Each event is tagged once: on the sentence it starts in, the one a game sound comes just before,
// or the one it follows closely (laughter comes right after the joke).
function eventTagsBySentence(inputs: TagInputs): Map<number, string[]> {
  const tags = new Map<number, string[]>();
  const { sentences } = inputs.transcript;
  for (const event of inputs.events.events) {
    const inside = sentences.find((s) => event.start >= s.start && event.start <= s.end);
    const caused = inside ? null : causedSentence(sentences, event);
    const sentence =
      inside ??
      caused ??
      sentences.findLast((s) => event.start > s.end && event.start <= s.end + EVENT_AFTER_S);
    if (sentence) {
      const length = `${(event.end - event.start).toFixed(1)}s${caused ? ' just before' : ''}`;
      const tag = `[${event.label.toUpperCase()} ${length}]`;
      tags.set(sentence.index, [...(tags.get(sentence.index) ?? []), tag]);
    }
  }
  return tags;
}

const compact = new Intl.NumberFormat('en', { notation: 'compact' });

// Only clips at or above the VOD's median views count, so a pile of one-view clips counts for nothing.
export function hotClips(clips: TwitchClips): TwitchClips {
  const least = median(clips.map((c) => c.views)) ?? 0;
  return clips.filter((c) => c.views >= least);
}

function clipTagsBySentence({ clips, transcript }: TagInputs): Map<number, string[]> {
  const counted = hotClips(clips);
  const tags = new Map<number, string[]>();
  for (const s of transcript.sentences) {
    const hits = counted.filter((c) => c.offsetS < s.end && c.offsetS + c.durationS > s.start);
    const views = hits.reduce((sum, c) => sum + c.views, 0);
    if (hits.length) {
      tags.set(s.index, [`[CLIPPED ×${hits.length}, ${compact.format(views)} views]`]);
    }
  }
  return tags;
}

// A spike is tagged on the last sentence in the stretch before it: chat reacts after the moment.
function chatTagsBySentence({ chat, transcript }: TagInputs): Map<number, string[]> {
  const tags = new Map<number, string[]>();
  for (const spike of chatSpikes(chat)) {
    const span = spikeSpan(spike);
    const sentence = transcript.sentences.findLast(
      (s) => s.start <= span.end && s.end >= span.start,
    );
    if (sentence) {
      tags.set(sentence.index, [`[CHAT ×${Math.round(spike.ratio)}]`]);
    }
  }
  return tags;
}

function gapLine(inputs: TagInputs, start: number, end: number): string {
  const labels = new Set(
    inputs.events.events.filter((e) => e.start < end && e.end > start).map((e) => e.label),
  );
  const details = [...labels];
  return `[—] (${clock(start)}–${clock(end)}) no speech${details.length ? `: ${details.join(', ')}` : ''}`;
}

type Context = {
  readonly inputs: TagInputs;
  readonly names: ReadonlyMap<string, string>;
  readonly signals: ReadonlyMap<number, Signals['sentences'][number]>;
  readonly loudAt: number;
  readonly events: ReadonlyMap<number, string[]>;
  readonly clips: ReadonlyMap<number, string[]>;
  readonly chat: ReadonlyMap<number, string[]>;
};

function tags(ctx: Context, s: Sentence): string[] {
  const signal = ctx.signals.get(s.index);
  const loud = signal?.loudnessLufs != null && signal.loudnessLufs >= ctx.loudAt;
  return [
    ...(loud ? ['[LOUD]'] : []),
    ...(ctx.events.get(s.index) ?? []),
    ...(ctx.clips.get(s.index) ?? []),
    ...(ctx.chat.get(s.index) ?? []),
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
  return [
    ...(first.start >= GAP_S ? [gapLine(ctx.inputs, 0, first.start)] : []),
    ...rangeLines(ctx, { from: 0, to: sentences.length - 1 }),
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
    clips: clipTagsBySentence(inputs),
    chat: chatTagsBySentence(inputs),
  };
  return {
    range: (range: SentenceRange) => rangeLines(ctx, range).join('\n'),
    wordRange: (range: SentenceRange) => rangeLines(ctx, range, true).join('\n'),
    full: () => fullLines(ctx).join('\n'),
  };
}
