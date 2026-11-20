// The numbered, tagged transcript that discovery and ranking read (product-plan §6 S5):
//   [143] (12:09–12:15) SPEAKER_01: The first ten investors all said no. [LOUD]
//   [144] (12:15–12:22) no speech [CHEERING 2.1s]
// No-speech lines (silent sentences, Phase 17) keep action (stunts, reveals, gameplay) visible to a
// text-only reader, and let Claude pick it by index. Tags come
// from the audio, the VOD's clips and its chat (Phase 9, 13, 15): moments are found before any video
// is downloaded. After merge, the look adds what it saw in mostly silent moments ([SEEN …]).
import {
  type AudioEvents,
  type Chat,
  GAME_EVENT_LEAD_S,
  GAME_EVENTS,
  type Look,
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
  // What the look saw in mostly silent moments (Phase 17); none before the look step has run.
  readonly looks?: readonly Look[];
};

// Bump when the line format or a threshold changes: the Claude steps that read it then re-run.
// 2: no expression or cut tags (Phase 9). 3: [CLIPPED] tags, and game sounds on the sentence after
// them (Phase 13). 4: [CHAT ×n] tags (Phase 15). 5: indexed no-speech lines (Phase 17). 6: [SEEN]
// tags from the look.
export const TAGGER_VERSION = 6;

const LOUD_LU = 6;
const EVENT_AFTER_S = 1.5;
// ponytail: a silent sentence is loud by its peak against the silence around it (game sound has
// no speech to compare with); both guesses, tune them on the first GTA jobs.
const SILENT_LOUD_LU = 6;
const SILENT_AROUND_S = 60;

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

// Each event is tagged once on a spoken sentence: the one it starts in, the one a game sound comes
// just before, or the one it follows closely (laughter comes right after the joke). One that starts
// in silence is also tagged on that silent sentence.
function eventTagsBySentence(inputs: TagInputs): Map<number, string[]> {
  const tags = new Map<number, string[]>();
  const add = (sentence: Sentence, tag: string) =>
    tags.set(sentence.index, [...(tags.get(sentence.index) ?? []), tag]);
  const spoken = inputs.transcript.sentences.filter((s) => !s.silent);
  const silent = inputs.transcript.sentences.filter((s) => s.silent);
  for (const event of inputs.events.events) {
    const startsIn = (s: Sentence) => event.start >= s.start && event.start <= s.end;
    const inside = spoken.find(startsIn);
    const caused = inside ? null : causedSentence(spoken, event);
    const sentence =
      inside ??
      caused ??
      spoken.findLast((s) => event.start > s.end && event.start <= s.end + EVENT_AFTER_S);
    const label = `${event.label.toUpperCase()} ${(event.end - event.start).toFixed(1)}s`;
    if (sentence) {
      add(sentence, `[${label}${caused ? ' just before' : ''}]`);
    }
    const quiet = inside ? undefined : silent.find(startsIn);
    if (quiet) {
      add(quiet, `[${label}]`);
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

// A spike is tagged on the last spoken sentence in the stretch before it (chat reacts after the
// moment), else on the last silent one.
function chatTagsBySentence({ chat, transcript }: TagInputs): Map<number, string[]> {
  const tags = new Map<number, string[]>();
  for (const spike of chatSpikes(chat)) {
    const span = spikeSpan(spike);
    const hits = transcript.sentences.filter((s) => s.start <= span.end && s.end >= span.start);
    const sentence = hits.findLast((s) => !s.silent) ?? hits.at(-1);
    if (sentence) {
      tags.set(sentence.index, [`[CHAT ×${Math.round(spike.ratio)}]`]);
    }
  }
  return tags;
}

// Spoken sentences 6 LU over the median spoken sentence; silent ones by their peak against the
// silent sentences around them.
function loudSentences({ transcript, signals }: TagInputs): Set<number> {
  const byIndex = new Map(signals.sentences.map((s) => [s.index, s]));
  const spoken = transcript.sentences.filter((s) => !s.silent);
  const silent = transcript.sentences.filter((s) => s.silent);
  const means = spoken.flatMap((s) => byIndex.get(s.index)?.loudnessLufs ?? []);
  const loudAt = (median(means) ?? Number.POSITIVE_INFINITY) + LOUD_LU;
  const peak = (s: Sentence) => byIndex.get(s.index)?.peakLufs ?? null;
  const loudSilence = (s: Sentence, lufs: number) => {
    const around = silent.filter((n) => Math.abs(n.start - s.start) <= SILENT_AROUND_S);
    return lufs >= (median(around.flatMap((n) => peak(n) ?? [])) ?? lufs) + SILENT_LOUD_LU;
  };
  const loud = [
    ...spoken.filter(
      (s) => (byIndex.get(s.index)?.loudnessLufs ?? Number.NEGATIVE_INFINITY) >= loudAt,
    ),
    ...silent.filter((s) => {
      const lufs = peak(s);
      return lufs !== null && loudSilence(s, lufs);
    }),
  ];
  return new Set(loud.map((s) => s.index));
}

function lookTag(look: Look): string {
  if (!look.visible) {
    return `[SEEN, nothing happens: ${look.seen}]`;
  }
  return look.payoffAt === null
    ? `[SEEN: ${look.seen}]`
    : `[SEEN: ${look.seen} | payoff ·{${look.payoffAt}}]`;
}

function lookTagsBySentence({ looks = [] }: TagInputs): Map<number, string[]> {
  const tags = new Map<number, string[]>();
  for (const look of looks) {
    tags.set(look.sentence, [...(tags.get(look.sentence) ?? []), lookTag(look)]);
  }
  return tags;
}

type Context = {
  readonly inputs: TagInputs;
  readonly names: ReadonlyMap<string, string>;
  readonly loud: ReadonlySet<number>;
  readonly events: ReadonlyMap<number, string[]>;
  readonly clips: ReadonlyMap<number, string[]>;
  readonly chat: ReadonlyMap<number, string[]>;
  readonly looks: ReadonlyMap<number, string[]>;
};

function tags(ctx: Context, s: Sentence): string[] {
  return [
    ...(ctx.loud.has(s.index) ? ['[LOUD]'] : []),
    ...(ctx.events.get(s.index) ?? []),
    ...(ctx.clips.get(s.index) ?? []),
    ...(ctx.chat.get(s.index) ?? []),
    ...(ctx.looks.get(s.index) ?? []),
    ...(s.lowConfidence ? ['[LOW-CONF]'] : []),
  ];
}

// With `withWords`, every word carries its index ("money{2214}") for edits at word level, and a
// silent sentence its tick range ("no speech·{5510–5516}").
function sentenceLine(ctx: Context, s: Sentence, withWords: boolean): string {
  const head = `[${s.index}] (${clock(s.start)}–${clock(s.end)})`;
  if (s.silent) {
    const ticks = withWords ? `·{${s.firstWord}–${s.lastWord}}` : '';
    return [`${head} no speech${ticks}`, ...tags(ctx, s)].join(' ');
  }
  const name = ctx.names.get(s.speaker);
  const speaker = name ? `${name} (${s.speaker})` : s.speaker;
  const words = ctx.inputs.transcript.words.slice(s.firstWord, s.lastWord + 1);
  const said = withWords ? words.map((w) => `${w.text}{${w.index}}`).join(' ') : s.text;
  return [`${head} ${speaker}: ${said}`, ...tags(ctx, s)].join(' ');
}

const rangeLines = (ctx: Context, { from, to }: SentenceRange, withWords = false): string[] =>
  ctx.inputs.transcript.sentences.slice(from, to + 1).map((s) => sentenceLine(ctx, s, withWords));

export function tagger(inputs: TagInputs, names: ReadonlyMap<string, string> = new Map()) {
  const ctx: Context = {
    inputs,
    names,
    loud: loudSentences(inputs),
    events: eventTagsBySentence(inputs),
    clips: clipTagsBySentence(inputs),
    chat: chatTagsBySentence(inputs),
    looks: lookTagsBySentence(inputs),
  };
  return {
    range: (range: SentenceRange) => rangeLines(ctx, range).join('\n'),
    wordRange: (range: SentenceRange) => rangeLines(ctx, range, true).join('\n'),
    full: () => rangeLines(ctx, { from: 0, to: inputs.transcript.sentences.length - 1 }).join('\n'),
  };
}
