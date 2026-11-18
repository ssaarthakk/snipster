import { z } from 'zod';

// Shorts research (16g): the Shorts doing best right now for a search, to pick topics and themes.

export const ResearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  // Only Shorts published in the last this many days.
  window: z.union([z.literal(1), z.literal(7), z.literal(30)]).default(7),
  top: z.number().int().min(1).max(50).default(20),
});
export type ResearchQuery = z.infer<typeof ResearchQuerySchema>;

const ResearchShortSchema = z.object({
  id: z.string(),
  title: z.string(),
  channel: z.string(),
  url: z.string(),
  views: z.number(),
  likes: z.number(),
  comments: z.number(),
  ageH: z.number(),
  durationS: z.number(),
  // 0–100: momentum, outlier and engagement, each as a percentile among these results.
  score: z.number(),
});
export type ResearchShort = z.infer<typeof ResearchShortSchema>;

export const ResearchResponseSchema = z.object({ shorts: z.array(ResearchShortSchema) });
