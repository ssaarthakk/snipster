import { z } from 'zod';

// The look (Phase 17): Claude sees numbered tiles of a mostly silent moment and says what happens
// in it. It names a tile, never a time; code maps the tile to a word index (ADR-0004).
export function lookAnswerSchema(tiles: number) {
  return z.object({
    // What happens on screen, facts only, in one or two sentences.
    seen: z.string().min(1).max(300),
    // false: nothing a viewer would watch for happens (a menu, driving around, a loading screen).
    visible: z.boolean(),
    // The tile where the action peaks (the crash, the kill, the WASTED screen); null without one.
    payoffTile: z.number().int().min(1).max(tiles).nullable(),
  });
}
export type LookAnswer = z.infer<ReturnType<typeof lookAnswerSchema>>;

// looks.json: one look per looked-at moment, tagged on `sentence`; `payoffAt` is a word index.
export const LooksSchema = z.object({
  looks: z.array(
    z.object({
      id: z.string(),
      sentence: z.number().int(),
      seen: z.string(),
      visible: z.boolean(),
      payoffAt: z.number().int().nullable(),
    }),
  ),
});
export type Looks = z.infer<typeof LooksSchema>;
export type Look = Looks['looks'][number];
