import { z } from 'zod';

// Envelope of every JSON line the Python worker prints on stdout.
export const WorkerLineSchema = z.looseObject({
  type: z.enum(['progress', 'log', 'result', 'error']),
});

export type WorkerLine = z.infer<typeof WorkerLineSchema>;
