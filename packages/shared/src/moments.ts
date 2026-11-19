import { z } from 'zod';
import { NicheSchema } from './style.ts';

// Moment engine files (product-plan §6 S5–S7). Claude answers with sentence indices only.

export const MetadataSchema = z.object({
  title: z.string(),
  description: z.string(),
  channel: z.string().nullable(),
  uploadDate: z.string().nullable(),
  // When the stream started (epoch s), so a live cut posted earlier isn't posted again from the VOD
  // (15d). Missing in files written before.
  startedAt: z.number().nullable().optional(),
});
export type Metadata = z.infer<typeof MetadataSchema>;

// Discovery lenses. With a style profile, "shorts" looks for what goes viral in the niche.
export const LENSES = ['story', 'emotion', 'shorts'] as const;
export type Lens = (typeof LENSES)[number];

const RangeSchema = z.object({ from: z.number().int(), to: z.number().int() });
export type SentenceRange = z.infer<typeof RangeSchema>;

const inOrder = (ranges: readonly SentenceRange[]) =>
  ranges.every((range, i) => range.from <= range.to && (ranges[i - 1]?.to ?? -1) < range.from);

// Built per episode, so an index past the last sentence fails validation and runLlm repairs it.
export function discoverSchema(sentenceCount: number) {
  const index = z
    .number()
    .int()
    .min(0)
    .max(Math.max(0, sentenceCount - 1));
  return z.object({
    speakers: z.array(z.object({ id: z.string(), name: z.string() })),
    candidates: z.array(
      z.object({
        ranges: z
          .array(z.object({ from: index, to: index }))
          .min(1)
          .max(3)
          .refine(inOrder, 'ranges must be in order and must not overlap'),
        score: z.number().int().min(0).max(100),
        hook: z.string(),
        payoff: z.string(),
        needsContext: z.boolean(),
        why: z.string(),
      }),
    ),
  });
}
export const DiscoverOutputSchema = discoverSchema(Number.MAX_SAFE_INTEGER);
export type DiscoverOutput = z.infer<typeof DiscoverOutputSchema>;
export type Candidate = DiscoverOutput['candidates'][number];

const SpanSchema = z.object({ start: z.number(), end: z.number() });
export type Span = z.infer<typeof SpanSchema>;

export const MergedSchema = z.object({
  candidates: z.array(
    z.object({
      // Numbered by start time, so the id leaks nothing about the score to the ranker.
      id: z.string(),
      ranges: z.array(RangeSchema),
      spans: z.array(SpanSchema),
      durationS: z.number(),
      score: z.number(),
      lenses: z.array(z.enum(LENSES)),
      hook: z.string(),
      payoff: z.string(),
      reasons: z.array(z.string()),
      // Checks it failed without being dropped (merge, grade): its Short is held for you to decide.
      flags: z.array(z.string()).optional(),
    }),
  ),
  // How many moments Claude found and how many each check dropped, so a stream with no Shorts can
  // say why. Missing in jobs merged before 2026-10-18.
  checks: z
    .object({ found: z.number(), context: z.number(), length: z.number(), unclear: z.number() })
    .optional(),
});

// Only where each moment starts: what the Review screen shows, readable from any merged.json.
export const MomentStartsSchema = z.object({
  candidates: z.array(MergedSchema.shape.candidates.element.pick({ id: true, spans: true })),
});
export type Merged = z.infer<typeof MergedSchema>;
export type MergedCandidate = Merged['candidates'][number];

// One tournament call: a verdict for every numbered pair, exactly once.
export function pairVerdictsSchema(pairCount: number) {
  return z.object({
    verdicts: z
      .array(
        z.object({
          pair: z.number().int().min(1).max(pairCount),
          winner: z.enum(['A', 'B']),
          close: z.boolean(),
          reason: z.string(),
        }),
      )
      .refine(
        (verdicts) =>
          verdicts.length === pairCount && new Set(verdicts.map((v) => v.pair)).size === pairCount,
        `answer every pair from 1 to ${pairCount} exactly once`,
      ),
  });
}

const MatchSchema = z.object({
  a: z.string(),
  b: z.string(),
  // null = tie (a close call that flipped when asked in reverse order).
  winner: z.string().nullable(),
  reason: z.string(),
});
export type Match = z.infer<typeof MatchSchema>;

export const RankingSchema = z.object({
  order: z.array(z.object({ id: z.string(), points: z.number() })),
  rounds: z.array(z.array(MatchSchema)),
});
export type Ranking = z.infer<typeof RankingSchema>;

// The grade step (docs/plans/2026-11-17-quality-bar.md): an absolute bar after the tournament's
// relative order. Only `strong` moments become Shorts.
export const GRADES = ['strong', 'maybe', 'weak'] as const;
export const MOMENT_KINDS = ['chaos', 'reaction', 'rp', 'clutch', 'discovery', 'talk'] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];
// The length a Short of each kind aims for (docs/research/2026-11-17-gaming-shorts.md): chaos and
// reactions land fast, a roleplay scene needs its setup, talk keeps the general 15–35 s.
export const KIND_LENGTH_S: Record<MomentKind, readonly [number, number]> = {
  chaos: [12, 30],
  reaction: [12, 30],
  clutch: [12, 30],
  rp: [30, 45],
  // A first look (16d): the streamer finds a mechanic or a detail, and the reveal needs its build-up.
  discovery: [15, 35],
  talk: [15, 35],
};

const gradeOf = (id: z.ZodType<string>) =>
  z.object({ id, grade: z.enum(GRADES), kind: z.enum(MOMENT_KINDS), reason: z.string() });
export const GradesSchema = z.object({ grades: z.array(gradeOf(z.string())) });
export type Grades = z.infer<typeof GradesSchema>;

// One grade call: every candidate shown graded exactly once.
export function gradesSchema(ids: readonly [string, ...string[]]) {
  return z.object({
    grades: z
      .array(gradeOf(z.enum(ids)))
      .refine(
        (grades) =>
          grades.length === ids.length && new Set(grades.map((g) => g.id)).size === ids.length,
        `grade every candidate (${ids.join(', ')}) exactly once`,
      ),
  });
}

const unit = z.number().min(0).max(1);
export const CamBoxSchema = z.object({
  x: unit,
  y: unit,
  w: unit,
  h: unit,
  // A VTuber avatar never goes full screen: large faces on screen are game characters.
  avatar: z.boolean().optional(),
});
export type CamBox = z.infer<typeof CamBoxSchema>;

// eval/set.json: the videos the eval runs on (product-plan §13).
export const EvalSetSchema = z.object({
  episodes: z.array(
    z.object({
      // Stable name: judgments are stored under it.
      id: z.string().regex(/^[a-z0-9-]+$/),
      url: z.url(),
      kind: z.string(),
      // Optional second signal: the creator's own Shorts cut from this video.
      clips: z.array(z.url()).default([]),
      // A VTuber's avatar box (0..1 of the frame): anime faces are not detected. For a streamer
      // it is only a hint; their facecam is found per piece of each Short (it moves between scenes).
      cam: CamBoxSchema.optional(),
      // The niche (styles/<niche>.profile.json) whose style the Shorts follow.
      style: NicheSchema.optional(),
    }),
  ),
});
export type EvalSet = z.infer<typeof EvalSetSchema>;

export const RATINGS = ['good', 'ok', 'bad'] as const;
export type Rating = (typeof RATINGS)[number];

// eval/judgments/<id>.json: your ratings, keyed by source time span rather than candidate id,
// so a re-run that finds the same moment keeps its rating.
export const JudgmentsSchema = z.object({
  ratings: z.array(
    z.object({
      spans: z.array(SpanSchema),
      rating: z.enum(RATINGS),
      note: z.string(),
      ratedAt: z.string(),
    }),
  ),
});
export type Judgments = z.infer<typeof JudgmentsSchema>;

// POST body of the local judge page (`pnpm eval judge`).
// What is rated: a raw moment (Phase 2 previews) or a finished Short (Phase 3).
const JUDGED_KINDS = ['moment', 'short'] as const;
export type JudgedKind = (typeof JUDGED_KINDS)[number];

export const RateRequestSchema = z.object({
  video: z.string(),
  kind: z.enum(JUDGED_KINDS),
  // Candidate id (c03) for a moment, rank number (02) for a Short.
  item: z.string(),
  rating: z.enum(RATINGS),
  note: z.string().max(1000),
});
