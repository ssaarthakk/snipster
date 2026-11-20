import { z } from 'zod';
import { interiorTick, spokenAfter, type Word } from './transcript.ts';

// Phase 16a: a narrator over the clip (docs/plans/2026-11-17-phase-16-narration-formats.md).
// Claude anchors each line to a word index or the Short's start or end, never a time (ADR-0004).

// Breeze TTS 2's designed voice reads about 162 words a minute.
const NARRATION_WPS = 2.7;
// The longest a line may run: a start line's pre-roll, an end line's tail, or a held pause.
const NARRATION_MAX_S = 4;
// A pause too short for this many words is no quiet beat.
const MIN_WORDS = 3;
const MAX_LINES = 4;

type Range = { readonly from: number; readonly to: number };

export function narrationShape(index: z.ZodNumber) {
  return z
    .array(
      z.object({
        // "start": the Short opens on it, before the first word; "end": after the last word; a word
        // index: in the pause after that word.
        at: z.union([z.literal('start'), z.literal('end'), index]),
        text: z.string().trim().min(1).max(160),
      }),
    )
    .max(MAX_LINES);
}
export type NarrationLine = z.infer<ReturnType<typeof narrationShape>>[number];
type NarrationAnchor = NarrationLine['at'];

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

// Where a Short's lines may go: its hook and segments, and a guess's freeze word (16d).
type Anchors = { readonly ranges: readonly Range[]; readonly frozen: number | null };

// The source seconds a line has: a word anchor gets the silence up to the next spoken word (ticks
// are that silence); the freeze word gets a held frame as long as its line.
function roomOf(words: readonly Word[], at: NarrationAnchor, frozen: number | null): number {
  if (typeof at !== 'number' || at === frozen) {
    return NARRATION_MAX_S;
  }
  const word = words[at];
  const next = spokenAfter(words, at);
  if (!word) {
    return 0;
  }
  return Math.min(NARRATION_MAX_S, next ? next.start - word.end : NARRATION_MAX_S);
}

const anchorName = (at: NarrationAnchor) => (typeof at === 'number' ? `word ${at}` : `"${at}"`);

function lineErrors(words: readonly Word[], line: NarrationLine, { ranges, frozen }: Anchors) {
  const { at } = line;
  if (typeof at === 'number' && !ranges.some((r) => at >= r.from && at <= r.to)) {
    return [`narration at word ${at}: that word is not in the Short's hook or segments`];
  }
  if (typeof at === 'number' && ranges.some((r) => interiorTick(words, r, at))) {
    return [`narration at word ${at}: that silence is cut; anchor the spoken word before it`];
  }
  const room = roomOf(words, at, frozen);
  const fits = Math.floor(room * NARRATION_WPS);
  if (fits < MIN_WORDS) {
    return [
      `narration at ${anchorName(at)}: the pause after it is ${room.toFixed(1)} s, too short for a ` +
        `line; anchor it to a longer pause, or use "start" or "end"`,
    ];
  }
  const count = wordCount(line.text);
  return count > fits
    ? [`narration at ${anchorName(at)} has ${count} words; ${room.toFixed(1)} s fits ${fits}`]
    : [];
}

// Design rules: 1–4 lines, one per anchor, each short enough for its room.
export function checkNarration(
  words: readonly Word[],
  lines: readonly NarrationLine[],
  anchors: Anchors,
): string[] {
  const errors = lines.length ? [] : ['write 1–4 narration lines'];
  const used = lines.map((l) => l.at);
  if (new Set(used).size < used.length) {
    errors.push('narration: one line per anchor');
  }
  return [...errors, ...lines.flatMap((line) => lineErrors(words, line, anchors))];
}

// narration.json (the narrate step): every spoken line of the job's Shorts, with its clip, its
// length and its words' times in the clip. Render finds a line by its text.
const SpokenWordSchema = z.object({ text: z.string(), start: z.number(), end: z.number() });
const SpokenLineSchema = z.object({
  text: z.string(),
  // Relative to the job folder.
  file: z.string(),
  durationS: z.number(),
  words: z.array(SpokenWordSchema),
});
export type SpokenLine = z.infer<typeof SpokenLineSchema>;
export const NarrationFileSchema = z.object({ lines: z.array(SpokenLineSchema) });

// The worker's `speak` answer: one entry per line asked for, in order.
export const SpeakOutputSchema = z.object({
  lines: z.array(SpokenLineSchema.omit({ text: true, file: true })),
});

// voice/reference.json in the data folder: the candidate voice picked in Settings and its words.
export const VoiceReferenceSchema = z.object({ candidate: z.number().int(), text: z.string() });
