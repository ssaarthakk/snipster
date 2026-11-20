import { z } from 'zod';

// Raw worker output (snipster-worker transcribe / diarize). Alignment can leave a word without
// times (numbers, symbols), so they are nullable here and filled in by core.
export const AsrOutputSchema = z.object({
  language: z.string(),
  words: z.array(
    z.object({
      text: z.string(),
      start: z.number().nullable(),
      end: z.number().nullable(),
      score: z.number().nullable(),
    }),
  ),
});
export type AsrOutput = z.infer<typeof AsrOutputSchema>;

const TurnSchema = z.object({ start: z.number(), end: z.number(), speaker: z.string() });
export type Turn = z.infer<typeof TurnSchema>;

export const DiarizationOutputSchema = z.object({ turns: z.array(TurnSchema) });

// transcript.json: the text every later step (and Claude) refers to by index.
const WordSchema = z.object({
  index: z.number().int(),
  text: z.string(),
  start: z.number(),
  end: z.number(),
  confidence: z.number(),
  speaker: z.string(),
  // A tick (Phase 17): about 1 s of footage without speech, indexed like a word. Its text and
  // speaker are empty.
  silent: z.literal(true).optional(),
});
export type Word = z.infer<typeof WordSchema>;

const SentenceSchema = z.object({
  index: z.number().int(),
  start: z.number(),
  end: z.number(),
  speaker: z.string(),
  text: z.string(),
  confidence: z.number(),
  // Claude is told to avoid clips that depend on these (product-plan §6 S3).
  lowConfidence: z.boolean(),
  firstWord: z.number().int(),
  lastWord: z.number().int(),
  // A silent sentence: a run of ticks.
  silent: z.literal(true).optional(),
});
export type Sentence = z.infer<typeof SentenceSchema>;

export const TranscriptSchema = z.object({
  language: z.string(),
  speakers: z.array(z.string()),
  words: z.array(WordSchema),
  sentences: z.array(SentenceSchema),
});
export type Transcript = z.infer<typeof TranscriptSchema>;

type Range = { readonly from: number; readonly to: number };

// The nearest spoken word from word i in one direction, skipping ticks. A loop, not a slice:
// tighten calls it on the whole transcript.
function nearestSpoken(words: readonly Word[], i: number, step: 1 | -1): Word | undefined {
  for (let j = i + step; j >= 0 && j < words.length; j += step) {
    const word = words[j];
    if (word && !word.silent) {
      return word;
    }
  }
  return undefined;
}

export const spokenBefore = (words: readonly Word[], i: number) => nearestSpoken(words, i, -1);
export const spokenAfter = (words: readonly Word[], i: number) => nearestSpoken(words, i, 1);

// A tick with spoken words on both sides inside the range: a pause, cut like any pause.
export function interiorTick(words: readonly Word[], range: Range, i: number): boolean {
  const before = spokenBefore(words, i)?.index ?? Number.NEGATIVE_INFINITY;
  const after = spokenAfter(words, i)?.index ?? Number.POSITIVE_INFINITY;
  return words[i]?.silent === true && before >= range.from && after <= range.to;
}

// The share of the ranges' played seconds that are ticks. An interior tick is a cut pause: it
// counts neither as silence nor toward the Short's length.
export function tickShare(words: readonly Word[], ranges: readonly Range[]): number {
  let ticks = 0;
  let total = 0;
  for (const r of ranges) {
    total += (words[r.to]?.end ?? 0) - (words[r.from]?.start ?? 0);
    for (let i = r.from; i <= r.to; i++) {
      const word = words[i];
      if (word?.silent) {
        const seconds = word.end - word.start;
        if (interiorTick(words, r, i)) {
          total -= seconds;
        } else {
          ticks += seconds;
        }
      }
    }
  }
  return total > 0 ? ticks / total : 0;
}
