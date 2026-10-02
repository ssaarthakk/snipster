import { z } from 'zod';
import { CamBoxSchema } from './moments.ts';
import { NicheSchema } from './style.ts';

// A channel Snipster may clip (product-plan §12 Sources). Nothing is processed from a source that
// is not allowed. The cam box is where its facecam or VTuber avatar sits (0..1 of the frame).
export const SourceInputSchema = z.object({
  name: z.string().trim().min(1),
  channelUrl: z.url(),
  niche: NicheSchema,
  allowed: z.boolean(),
  cam: CamBoxSchema.nullable(),
});
export type SourceInput = z.infer<typeof SourceInputSchema>;

export const SourceSchema = SourceInputSchema.extend({ id: z.string() });
export type Source = z.infer<typeof SourceSchema>;
