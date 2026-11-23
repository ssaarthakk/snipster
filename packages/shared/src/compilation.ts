import { z } from 'zod';
import { MetaSchema } from './edl.ts';

// 16e: a compilation Short cut from finished Shorts across VODs (ADR-0014): a Top 5 ranking, or a
// themed montage. It cuts each clip from a Short's clean copy, so it works after the source is gone.

const RANKED = 5;
const CLIP_MIN_S = 2.5;
const CLIP_MAX_S = 12;
const TOTAL_MIN_S = 20;
const TOTAL_MAX_S = 55;
const LINE_MAX_WORDS = 10;

const ClipWordSchema = z.object({ text: z.string(), start: z.number(), end: z.number() });
export type ClipWord = z.infer<typeof ClipWordSchema>;

// A finished Short a compilation may cut from: its clean copy (absolute path) and its words, in
// the copy's time.
export const CompCandidateSchema = z.object({
  id: z.string(),
  file: z.string(),
  title: z.string(),
  streamer: z.string(),
  // The stream it was cut from, credited in the compilation's description.
  url: z.string(),
  words: z.array(ClipWordSchema),
});
export type CompCandidate = z.infer<typeof CompCandidateSchema>;

const COMP_KINDS = ['ranking', 'montage'] as const;

// 0 when the range is not within the clip's words (clipErrors reports it).
function span(c: CompCandidate | undefined, from: number, to: number): number {
  const [first, last] = [c?.words[from], c?.words[to]];
  return first && last && from <= to ? last.end - first.start : 0;
}

const clipShape = (ids: [string, ...string[]]) =>
  z.object({
    clip: z.enum(ids),
    // Indices into that clip's own words.
    from: z.number().int().min(0),
    to: z.number().int().min(0),
    // A ranking's slot text; a montage shows the streamer instead.
    label: z.string().min(1).max(20),
    // The white box's reaction line.
    caption: z.string().min(1).max(60),
    // What the narrator says as the clip starts, or null.
    narration: z.string().trim().min(1).max(100).nullable(),
  });
type PickedClip = z.infer<ReturnType<typeof clipShape>>;

function clipErrors(c: PickedClip, candidate: CompCandidate | undefined): string[] {
  const words = candidate?.words.length ?? 0;
  if (c.from > c.to || c.to >= words) {
    return [`clip ${c.clip}: words ${c.from}–${c.to} must be in order within 0–${words - 1}`];
  }
  // The times let Claude fix the stretch on the repair try; the length alone left it guessing.
  const [start, end] = [candidate?.words[c.from]?.start ?? 0, candidate?.words[c.to]?.end ?? 0];
  const seconds = end - start;
  // The count, not just "too long": Claude miscounts, and a bare limit got rewrites that grew.
  const narrated = c.narration?.split(/\s+/).length ?? 0;
  return [
    ...(seconds < CLIP_MIN_S || seconds > CLIP_MAX_S
      ? [
          `clip ${c.clip}: words ${c.from}–${c.to} run ${start.toFixed(1)}–${end.toFixed(1)} s (${seconds.toFixed(1)} s); keep each ${CLIP_MIN_S}–${CLIP_MAX_S} s`,
        ]
      : []),
    ...(narrated > LINE_MAX_WORDS
      ? [`clip ${c.clip}: the narration line has ${narrated} words; cut it to ${LINE_MAX_WORDS}`]
      : []),
  ];
}

function pickErrors(
  kind: (typeof COMP_KINDS)[number],
  clips: readonly PickedClip[],
  byId: ReadonlyMap<string, CompCandidate>,
): string[] {
  const total = clips.reduce((sum, c) => sum + span(byId.get(c.clip), c.from, c.to), 0);
  return [
    ...(kind === 'ranking' && clips.length !== RANKED
      ? [`a ranking has exactly ${RANKED} clips`]
      : []),
    ...(new Set(clips.map((c) => c.clip)).size < clips.length ? ['use each clip once'] : []),
    ...clips.flatMap((c) => clipErrors(c, byId.get(c.clip))),
    ...(total < TOTAL_MIN_S || total > TOTAL_MAX_S
      ? [`the clips last ${total.toFixed(1)} s; keep them ${TOTAL_MIN_S}–${TOTAL_MAX_S} s`]
      : []),
  ];
}

const isTitleWord = (title: string, word: string | null) =>
  word === null || title.toLowerCase().split(/\s+/).includes(word.toLowerCase());

// Claude's pick (prompts/compile*.md). Clips come in play order: a ranking counts down, #5 first.
export function compilationSchema(candidates: readonly CompCandidate[]) {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const ids = candidates.map((c) => c.id) as [string, ...string[]];
  return z
    .object({
      kind: z.enum(COMP_KINDS),
      // The title band, e.g. "Ranking Real Spiderman ASMR".
      title: z.string().min(1).max(40),
      // One word of the title, shown in red.
      titleAccent: z.string().trim().min(1).nullable().default(null),
      clips: z.array(clipShape(ids)).min(4).max(6),
      meta: MetaSchema,
    })
    .superRefine((comp, ctx) => {
      const errors = [
        ...(isTitleWord(comp.title, comp.titleAccent)
          ? []
          : [`titleAccent "${comp.titleAccent}" must be one word of the title, or null`]),
        ...pickErrors(comp.kind, comp.clips, byId),
      ];
      for (const message of errors) {
        ctx.addIssue({ code: 'custom', message });
      }
    });
}

// comp.json: the pick, each clip resolved to its clean copy and seconds in it.
export const CompFileSchema = z.object({
  kind: z.enum(COMP_KINDS),
  title: z.string(),
  titleAccent: z.string().nullable().default(null),
  meta: MetaSchema,
  clips: z.array(
    z.object({
      file: z.string(),
      start: z.number(),
      end: z.number(),
      streamer: z.string(),
      url: z.string(),
      label: z.string(),
      caption: z.string(),
      narration: z.string().nullable(),
    }),
  ),
});
export type CompFile = z.infer<typeof CompFileSchema>;
