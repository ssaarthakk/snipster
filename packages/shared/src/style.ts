import { z } from 'zod';

// A niche's style, learned from the most-viewed Shorts of clip channels in that niche
// (product-plan §8, ADR-0007). It guides Claude's editing; captions and render settings stay yours.

export const NicheSchema = z.string().regex(/^[a-z0-9-]+$/);

// styles/<niche>.json: where the reference Shorts come from.
export const StyleSourcesSchema = z.object({
  channels: z.array(z.object({ name: z.string(), url: z.url() })).min(1),
  // The most-viewed of each channel's latest `recent` Shorts, so the references show today's style.
  recent: z.number().int().positive(),
  perChannel: z.number().int().positive(),
});
export type StyleSources = z.infer<typeof StyleSourcesSchema>;

const SpreadSchema = z.object({ p25: z.number(), median: z.number(), p75: z.number() });
export type Spread = z.infer<typeof SpreadSchema>;

// Measured per reference Short; the profile keeps each measure's spread across the references.
const StatsSchema = z.object({
  lengthS: SpreadSchema,
  cutsPer10s: SpreadSchema,
  wordsPerSecond: SpreadSchema,
  firstWordS: SpreadSchema,
  // 90th-percentile gap between words: how long the longest ordinary pauses are.
  pauseS: SpreadSchema,
});
export type Measures = Record<keyof z.infer<typeof StatsSchema>, number>;

const PatternSchema = z.object({ pattern: z.string(), example: z.string() });

// Claude's reading of the references, numbered 1..count in the prompt.
export function styleAnswerSchema(referenceCount: number) {
  const reference = z.number().int().min(1).max(referenceCount);
  return z.object({
    momentTypes: z.array(z.string()).min(3).max(8),
    hookPatterns: z.array(PatternSchema).min(3).max(6),
    titlePatterns: z.array(PatternSchema).min(3).max(5),
    notes: z.string(),
    examples: z
      .array(z.object({ reference, why: z.string() }))
      .length(3)
      .refine((e) => new Set(e.map((x) => x.reference)).size === 3, 'pick 3 different references'),
  });
}

const ReferenceSchema = z.object({
  url: z.string(),
  channel: z.string(),
  title: z.string(),
  views: z.number(),
});
export type Reference = z.infer<typeof ReferenceSchema>;

// styles/<niche>.profile.json
export const StyleProfileSchema = z.object({
  niche: NicheSchema,
  builtAt: z.string(),
  references: z.array(ReferenceSchema),
  stats: StatsSchema,
  momentTypes: z.array(z.string()),
  hookPatterns: z.array(PatternSchema),
  titlePatterns: z.array(PatternSchema),
  notes: z.string(),
  examples: z.array(ReferenceSchema.extend({ transcript: z.string(), why: z.string() })),
});
export type StyleProfile = z.infer<typeof StyleProfileSchema>;
