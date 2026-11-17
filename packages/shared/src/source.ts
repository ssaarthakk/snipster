import { z } from 'zod';
import { CamBoxSchema } from './moments.ts';
import { NicheSchema } from './style.ts';

// A channel Snipster may clip (product-plan §12 Sources). No new job runs from a source that is not
// allowed; the Shorts it already made still post (ADR-0012). The cam box is where its facecam or VTuber avatar sits (0..1 of the frame).
export const SourceInputSchema = z.object({
  name: z.string().trim().min(1),
  // null: an "Other" source for links you paste yourself; it is never checked for new streams.
  channelUrl: z.url().nullable(),
  niche: NicheSchema,
  allowed: z.boolean(),
  // false: clipped for marketing samples, never posted to YouTube.
  post: z.boolean(),
  cam: CamBoxSchema.nullable(),
});
export type SourceInput = z.infer<typeof SourceInputSchema>;

export const SourceSchema = SourceInputSchema.extend({ id: z.string() });
export type Source = z.infer<typeof SourceSchema>;
