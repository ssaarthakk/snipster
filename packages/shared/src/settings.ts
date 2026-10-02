import { z } from 'zod';

// Settings you change in the app (product-plan §12). Stored by the daemon; every job reads them.

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
const StepModelSchema = z.object({ model: z.string().trim().min(1), effort: z.enum(EFFORTS) });
export type StepModel = z.infer<typeof StepModelSchema>;

export const SettingsSchema = z.object({
  // Model and effort of each Claude step.
  models: z.object({
    discover: StepModelSchema,
    rank: StepModelSchema,
    design: StepModelSchema,
    review: StepModelSchema,
    judge: StepModelSchema,
  }),
  // Top-ranked moments turned into Shorts per video.
  shortsPerVideo: z.number().int().min(1).max(12),
  // Shorts the safety gate posts per video; the rest wait on hold.
  postsPerVideo: z.number().int().min(0).max(12),
});
export type Settings = z.infer<typeof SettingsSchema>;
export type ClaudeStep = keyof Settings['models'];

const OPUS: StepModel = { model: 'opus', effort: 'high' };

export const DEFAULT_SETTINGS: Settings = {
  models: { discover: OPUS, rank: OPUS, design: OPUS, review: OPUS, judge: OPUS },
  shortsPerVideo: 6,
  postsPerVideo: 4,
};
