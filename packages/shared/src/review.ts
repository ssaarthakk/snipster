import { z } from 'zod';
import { designSchema } from './edl.ts';
import type { Word } from './transcript.ts';

// S10 visual review (product-plan §6).

type Range = { readonly from: number; readonly to: number };

// A fix is a whole revised EDL intent, checked exactly like a design (same word window and rules),
// so an invalid fix goes back to Claude through runLlm's repair retry.
export function reviewSchema(words: readonly Word[], window: Range) {
  return z
    .object({
      verdict: z.enum(['pass', 'fix', 'drop']),
      // What is wrong, each with the output time it is seen at (for the log and the next round).
      issues: z.array(z.object({ atS: z.number(), problem: z.string() })),
      reason: z.string(),
      intent: designSchema(words, window).nullable(),
    })
    .refine((a) => a.verdict !== 'fix' || (a.intent !== null && a.intent.skip === null), {
      message: 'a fix needs the revised intent (with skip: null)',
    });
}
