import { z } from 'zod';

// First-run setup of the installed app (Phase 12): yt-dlp copied to the data folder, the Python
// worker built there with uv, then its self-check. Development needs none of it (always ready).
export const SetupStateSchema = z.object({
  status: z.enum(['installing', 'ready', 'failed']),
  // The step under way (or the one that failed).
  step: z.enum(['tools', 'worker', 'check']).nullable(),
  // uv's latest progress line while installing; why it failed, when it did.
  detail: z.string().nullable(),
});
export type SetupState = z.infer<typeof SetupStateSchema>;

export const SETUP_READY: SetupState = { status: 'ready', step: null, detail: null };
