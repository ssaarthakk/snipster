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
});
export type Job = z.infer<typeof JobSchema>;
