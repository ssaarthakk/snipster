import { z } from 'zod';

// Used for both jobs and their steps: a job is waiting_for_quota while any Claude step is.
const StatusSchema = z.enum(['pending', 'running', 'done', 'failed', 'waiting_for_quota']);
export type Status = z.infer<typeof StatusSchema>;

const StepStateSchema = z.object({
  status: StatusSchema,
  error: z.string().optional(),
  updatedAt: z.string(),
});
export type StepState = z.infer<typeof StepStateSchema>;

export const JobSchema = z.object({
  id: z.string(),
  url: z.string(),
  status: StatusSchema,
  createdAt: z.string(),
  stepStates: z.record(z.string(), StepStateSchema),
});
export type Job = z.infer<typeof JobSchema>;
