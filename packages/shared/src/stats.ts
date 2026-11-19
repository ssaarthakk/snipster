import { z } from 'zod';
import { GATES, HOLD_KINDS } from './judge.ts';
import { NicheSchema, StyleProfileSchema } from './style.ts';

// Phase 8, the learning loop (product-plan §6 S13): each posted Short's first 7 days on YouTube,
// and the style versions learned from your own winners and losers.

// A posted Short's numbers from YouTube Analytics over its first 7 days (publish day + 6).
export const PostStatsSchema = z.object({
  views: z.number(),
  engagedViews: z.number(),
  // Can pass 100: a Short that loops is watched more than once.
  avgViewPct: z.number(),
  avgViewS: z.number(),
  likes: z.number(),
  subsGained: z.number(),
  // The 7 days are over and YouTube's 2–3 day delay has passed: these numbers no longer change.
  final: z.boolean(),
  capturedAt: z.string(),
});
export type PostStats = z.infer<typeof PostStatsSchema>;

const LabelSchema = z.enum(['winner', 'loser']);
export type Label = z.infer<typeof LabelSchema>;

// Shorts with final stats a channel needs before it learns: fewer, and a quarter of them would be
// noise, not a pattern (product-plan §6 S13).
export const MIN_TO_LEARN = 20;

// A learned profile for one niche. Only one per niche is active; none active means the checked-in
// styles/<niche>.profile.json.
export const StyleVersionSchema = z.object({
  id: z.string(),
  niche: NicheSchema,
  createdAt: z.string(),
  // How many of your posted Shorts (with final stats) it learned from.
  basedOn: z.number().int(),
  active: z.boolean(),
  // Compared once with the version it replaced, after enough Shorts (kept or rolled back).
  judged: z.boolean(),
  profile: StyleProfileSchema,
});
export type StyleVersion = z.infer<typeof StyleVersionSchema>;

// The Stats screen: each published Short with its numbers, and each version with how its Shorts did.
const StatsRowSchema = z.object({
  postId: z.string(),
  niche: NicheSchema,
  title: z.string(),
  slotAt: z.string(),
  videoId: z.string(),
  // The style version the Short was designed with (null: the checked-in profile).
  styleVersion: z.string().nullable(),
  stats: PostStatsSchema.nullable(),
  label: LabelSchema.nullable(),
  // Where the safety check left it (a posted `held` one is one you approved), and what it flagged.
  // null: its job folder is gone or it was never judged.
  gate: z.enum(GATES).nullable(),
  heldFor: z.array(z.enum(HOLD_KINDS)),
  // Held at first, then cleared after its failures went back to the editor (the heal loop).
  healed: z.boolean(),
});
export type StatsRow = z.infer<typeof StatsRowSchema>;

const VersionSummarySchema = z.object({
  // null: the checked-in profile every niche starts from.
  id: z.string().nullable(),
  niche: NicheSchema,
  createdAt: z.string().nullable(),
  basedOn: z.number().int(),
  active: z.boolean(),
  notes: z.string(),
  // Its Shorts with final stats, and their average view percentage (null without any).
  shorts: z.number().int(),
  avgViewPct: z.number().nullable(),
});
export type VersionSummary = z.infer<typeof VersionSummarySchema>;

export const StatsResponseSchema = z.object({
  rows: z.array(StatsRowSchema),
  versions: z.array(VersionSummarySchema),
});
export type StatsResponse = z.infer<typeof StatsResponseSchema>;

export const ActiveStyleRequestSchema = z.object({ versionId: z.string().nullable() });
