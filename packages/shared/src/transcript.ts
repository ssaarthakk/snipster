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
});
export type Sentence = z.infer<typeof SentenceSchema>;

export const TranscriptSchema = z.object({
  language: z.string(),
  speakers: z.array(z.string()),
  words: z.array(WordSchema),
  sentences: z.array(SentenceSchema),
});
export type Transcript = z.infer<typeof TranscriptSchema>;
