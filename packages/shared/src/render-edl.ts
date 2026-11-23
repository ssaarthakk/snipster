import { z } from 'zod';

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

// A compilation's text (16e): title band (`accent`: its red word), ranking slots (`rank`; the text is
// the label), reaction box, streamer name. `x`, `y`: output px, anchored as the style aligns.
const OverlaySchema = z.object({
  start: z.number(),
  end: z.number(),
  style: z.enum(['Title', 'Slot', 'Box', 'Name']),
  text: z.string(),
  x: z.number(),
  y: z.number(),
  rank: z.number().int().min(1).optional(),
  accent: z.string().nullish(),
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
  hookWhite: z.array(z.string()).optional(),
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
