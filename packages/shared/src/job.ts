import { z } from 'zod';

// Used for both jobs and their steps: a job is waiting_for_quota while any Claude step is.
const StatusSchema = z.enum(['pending', 'running', 'done', 'failed', 'waiting_for_quota']);
export type Status = z.infer<typeof StatusSchema>;

// The pseudo-step a job you cancelled fails with (Retry removes it).
export const CANCEL_STEP = 'cancel';

const StepStateSchema = z.object({
  status: StatusSchema,
  error: z.string().optional(),
  updatedAt: z.string(),
});
export type StepState = z.infer<typeof StepStateSchema>;

// manual: you started it; auto: discovery found a VOD (night window); live: a cut of a live moment.
export const ORIGINS = ['manual', 'auto', 'live'] as const;
export type Origin = (typeof ORIGINS)[number];

export const JobSchema = z.object({
  id: z.string(),
  url: z.string(),
  // The source it was clipped for; null for jobs from before sources existed.
  sourceId: z.string().nullable(),
  status: StatusSchema,
  // When its source video and audio were deleted (the Shorts stay); null while they're on disk.
  freedAt: z.string().nullable(),
  createdAt: z.string(),
  stepStates: z.record(z.string(), StepStateSchema),
  // Optional: jobs from older daemons' events have none (read as manual).
  origin: z.enum(ORIGINS).optional(),
});
export type Job = z.infer<typeof JobSchema>;
