import { z } from 'zod';
import { JudgementSchema, ReviewNoteSchema } from './judge.ts';
import { checkNarration, narrationShape } from './narration.ts';
import { tickShare, type Word } from './transcript.ts';

// EDL intent (Claude) → render EDL (code). ADR-0004: Claude only writes word indices.

const HOOK_MAX_S = 3.5;
// Before tightening; pause and filler cuts shorten a Short by 10–30%.
const RAW_MIN_S = 15;
const RAW_MAX_S = 60;
// 17c: a mostly silent Short has no opening line, so its on-screen text says what is happening.
const SILENT_SHARE = 0.5;
// Sentence punctuation at the end of a word, including closing quotes and Japanese marks.
export const SENTENCE_END = /[.?!…。！？]["')\]]*$/;
// A Short ends on a finished thought: sentence punctuation, or a clear pause after the last word.
// A tick is that pause (its gap to the word is 0), so ending on one or before one counts too.
const END_PAUSE_S = 0.5;

function endsThought(words: readonly Word[], last: Range | undefined): boolean {
  const word = last ? words[last.to] : undefined;
  const next = last ? words[last.to + 1] : undefined;
  return (
    !word ||
    !next ||
    word.silent === true ||
    next.silent === true ||
    SENTENCE_END.test(word.text) ||
    next.start - word.end >= END_PAUSE_S
  );
}

type Range = { readonly from: number; readonly to: number };

function rangeSeconds(words: readonly Word[], range: Range): number {
  const first = words[range.from];
  const last = words[range.to];
  return first && last ? last.end - first.start : 0;
}

function checkRanges(words: readonly Word[], hook: Range | null, segments: readonly Range[]) {
  const errors: string[] = [];
  for (const r of [...(hook ? [hook] : []), ...segments]) {
    if (r.from > r.to) {
      errors.push(`range ${r.from}–${r.to} ends before it starts`);
    }
  }
  segments.forEach((s, i) => {
    const previous = segments[i - 1];
    if (previous && s.from <= previous.to) {
      errors.push(`segment ${s.from}–${s.to} must start after the previous one ends`);
    }
  });
  if (!endsThought(words, segments.at(-1))) {
    errors.push('end on a finished sentence: the last segment stops mid-sentence');
  }
  if (hook && rangeSeconds(words, hook) > HOOK_MAX_S) {
    errors.push(`the hook is ${rangeSeconds(words, hook).toFixed(1)} s; keep it ≤ ${HOOK_MAX_S} s`);
  }
  const total = [...(hook ? [hook] : []), ...segments].reduce(
    (sum, r) => sum + rangeSeconds(words, r),
    0,
  );
  if (total < RAW_MIN_S || total > RAW_MAX_S) {
    errors.push(
      `hook + segments last ${total.toFixed(1)} s; keep them between ${RAW_MIN_S} and ${RAW_MAX_S} s`,
    );
  }
  return errors;
}

// 16d: a single Short; a reveal (the hook is the payoff, shown blurred first, then the build-up and
// the payoff clear); a guess (the frame holds on the setup's last word, then the payoff).
export const FORMATS = ['single', 'reveal', 'guess'] as const;
export type Format = (typeof FORMATS)[number];

// What code rolled for one Short (designStep): the format to use when the moment fits it ("single"
// is always allowed), and whether it has a narrator.
export type ShortPlan = { readonly format: Format; readonly narrated: boolean };

function checkPlan(intent: Pick<EdlIntent, 'format' | 'narration'>, plan: ShortPlan): string[] {
  const errors: string[] = [];
  if (intent.format !== plan.format && intent.format !== 'single') {
    errors.push(`format: use "${plan.format}", or "single" when the moment doesn't fit it`);
  }
  if (!plan.narrated && intent.narration.length) {
    errors.push('this Short has no narrator: narration must be []');
  }
  return errors;
}
export function checkFormat({
  format,
  hook,
  segments,
  freezeAt,
}: Pick<EdlIntent, 'format' | 'hook' | 'segments' | 'freezeAt'>): string[] {
  const replayed = hook !== null && segments.some((s) => s.from <= hook.to && hook.from <= s.to);
  const errors: string[] = [];
  if (format === 'reveal' && !replayed) {
    errors.push('a reveal needs a hook: the payoff words, which a segment plays again');
  }
  if (format !== 'reveal' && replayed) {
    errors.push('the hook plays once: the segments must not repeat its words');
  }
  const setups = segments.slice(0, -1).map((s) => s.to);
  if (format === 'guess' && (freezeAt === null || !setups.includes(freezeAt))) {
    errors.push('a guess freezes on the last word of a segment before the last: set freezeAt');
  }
  if (format !== 'guess' && freezeAt !== null) {
    errors.push('freezeAt is for a guess only: set it to null');
  }
  return errors;
}

// A Short's YouTube title, description and hashtags.
export const MetaSchema = z.object({
  title: z.string().min(1).max(80),
  description: z.string().max(500),
  hashtags: z.array(z.string()).max(6),
});

const HookOptionsSchema = z.array(z.string().min(1).max(50)).max(3);

function intentShape(index: z.ZodNumber) {
  const range = z.object({ from: index, to: index });
  return z.object({
    // Not every ranked moment is Shorts material: a reason here means "don't make this Short".
    skip: z.string().nullable(),
    // Cold open: the punchiest line, played first, then the body.
    hook: range.nullable(),
    segments: z.array(range).min(1).max(5),
    format: z.enum(FORMATS),
    freezeAt: index.nullable(),
    // On-screen text for the first seconds, only when it adds context or curiosity: 3 options from
    // different formulas (16c), or none. Code scores them and shows the best as `hookText`.
    hookOptions: HookOptionsSchema,
    hookText: z.string().min(1).max(50).nullable(),
    // The pause before these words stays (a beat before the key line).
    keepPauses: z.array(index).max(4),
    meta: MetaSchema,
    thumbnailWord: index,
    // What the narrator says (16a); code places and mixes it (edl/narration.ts).
    narration: narrationShape(index),
    why: z.string(),
  });
}

// Intents saved before Phase 16 have no narration, hook options or format.
export const EdlIntentSchema = intentShape(z.number().int()).extend({
  hookOptions: HookOptionsSchema.default([]),
  format: z.enum(FORMATS).default('single'),
  freezeAt: z.number().int().nullable().default(null),
  narration: narrationShape(z.number().int()).default([]),
});
export type EdlIntent = z.infer<typeof EdlIntentSchema>;

// Built per moment: indices are bounded to the words Claude was shown, and the refinements use
// real word times, so an invalid edit goes back to Claude through runLlm's repair retry.
// `plan`: the rolled format and narrator (without one, any format, always narrated).
export function designSchema(words: readonly Word[], window: Range, plan?: ShortPlan) {
  return intentShape(z.number().int().min(window.from).max(window.to)).superRefine(
    (intent, ctx) => {
      // A declined moment needs no valid edit.
      if (intent.skip !== null) {
        return;
      }
      const ranges = [...(intent.hook ? [intent.hook] : []), ...intent.segments];
      const narrated = plan?.narrated ?? true;
      const errors = [
        ...checkRanges(words, intent.hook, intent.segments),
        ...checkFormat(intent),
        ...(plan ? checkPlan(intent, plan) : []),
        ...(tickShare(words, ranges) >= SILENT_SHARE && !intent.hookOptions.length
          ? ['a Short with little speech needs hookOptions that say what is happening']
          : []),
        ...(narrated
          ? checkNarration(words, intent.narration, { ranges, frozen: intent.freezeAt })
          : []),
      ];
      for (const message of errors) {
        ctx.addIssue({ code: 'custom', message });
      }
    },
  );
}

// Render EDL: what ffmpeg follows. Source times in seconds; boxes in source pixels.
const BoxSchema = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
export type Box = z.infer<typeof BoxSchema>;

const LAYOUTS = ['single', 'split', 'stream', 'fallback'] as const;
export type Layout = (typeof LAYOUTS)[number];

// A point of a game crop's pan (13i): its x (source px) at a time in the piece.
const PanKeySchema = z.object({ clipT: z.number(), x: z.number() });
export type PanKey = z.infer<typeof PanKeySchema>;

const PieceSchema = z.object({
  // Index into `inputs`: the source span this piece is trimmed from.
  input: z.number().int(),
  srcStart: z.number(),
  srcEnd: z.number(),
  layout: z.enum(LAYOUTS),
  // single: [crop] · split: [top, bottom] · stream: [content, facecam] · fallback: []
  crops: z.array(BoxSchema),
  // stream only: the content crop's x (crops[0]) follows the action, linear between these keys in
  // piece time (render/graph.ts). Without it the crop stays where crops[0] puts it.
  pan: z.array(PanKeySchema).optional(),
  // stream only: the game panel pushes in on these beats (piece time; one before 0 began in the
  // previous piece). Placed by code, not Claude (13j).
  punch: z.array(z.number()).optional(),
  zoom: z.number(),
  // 16d: a reveal's tease is blurred; a guess holds this piece's last frame this long, silent.
  blur: z.boolean().optional(),
  freezeS: z.number().optional(),
  // Where captions sit (output px from the top), away from the faces of this layout.
  captionY: z.number(),
  // Top of the hook box when this piece opens the Short; also off the faces.
  hookY: z.number(),
});
export type Piece = z.infer<typeof PieceSchema>;
// How long a piece lasts in the Short: its source span and its freeze.
export const pieceS = (p: Piece) => p.srcEnd - p.srcStart + (p.freezeS ?? 0);

const CaptionWordSchema = z.object({
  text: z.string(),
  start: z.number(),
  end: z.number(),
  // Starts a new caption line (sentence start or a pause).
  lineStart: z.boolean(),
});
export type CaptionWord = z.infer<typeof CaptionWordSchema>;

// Text a compilation (16e) puts on screen besides captions: its title band, the ranking's slots, the
// reaction box and the streamer's name. `x`, `y`: output px, anchored as the style aligns.
const OverlaySchema = z.object({
  start: z.number(),
  end: z.number(),
  style: z.enum(['Title', 'Slot', 'Box', 'Name']),
  text: z.string(),
  x: z.number(),
  y: z.number(),
});
export type Overlay = z.infer<typeof OverlaySchema>;

export const RenderEdlSchema = z.object({
  source: z.object({ width: z.number(), height: z.number() }),
  // The output frame rate (outputFps). EDLs saved before it was stored were rendered at 30.
  fps: z.number().default(30),
  // An action Short (edl/action.ts): game-first framing, punch-ins on its beats.
  action: z.boolean().default(false),
  // One seek per intent range (hook and each segment); pieces are trims inside them.
  inputs: z.array(z.object({ srcStart: z.number(), srcEnd: z.number() })),
  pieces: z.array(PieceSchema),
  captions: z.array(CaptionWordSchema),
  hookText: z.string().nullable(),
  // The narrator's clips (16a): each from its output start, mixed over the ducked stream.
  narration: z
    .array(z.object({ file: z.string(), start: z.number(), durationS: z.number() }))
    .default([]),
  overlays: z.array(OverlaySchema).default([]),
  durationS: z.number(),
  thumbnailS: z.number(),
  meta: z.object({ title: z.string(), description: z.string(), hashtags: z.array(z.string()) }),
});
export type RenderEdl = z.infer<typeof RenderEdlSchema>;

// shorts/NN.motion.json: each piece's pan (null: still), kept while the pieces (the key) are the same.
export const MotionFileSchema = z.object({
  key: z.string(),
  pans: z.array(z.array(PanKeySchema).nullable()),
});

// shorts/index.json (design), rendered.json (render), reviewed.json (review) and judged.json
// (judge): one entry per top-ranked moment.
// A Short that Claude declined, could not design, or that compiles to an unusable edit keeps its
// error; the others still ship. A failing ffmpeg run fails the step instead, so a rerun retries it.
export const ShortsSchema = z.object({
  shorts: z.array(
    z.object({
      nn: z.string(),
      candidateId: z.string(),
      error: z.string().nullable(),
      durationS: z.number().optional(),
      title: z.string().optional(),
      // Checks the moment failed without being dropped; the judge holds the Short for them.
      flags: z.array(z.string()).optional(),
      // Set by the review step (shorts/reviewed.json) and the judge step (shorts/judged.json).
      review: ReviewNoteSchema.optional(),
      judge: JudgementSchema.optional(),
      // The safety check held it, its failures went back to the editor, and the edit it got then
      // passed (judge then holds the second judgement).
      healed: z.boolean().optional(),
    }),
  ),
});
export type Shorts = z.infer<typeof ShortsSchema>;
export type ShortEntry = Shorts['shorts'][number];
