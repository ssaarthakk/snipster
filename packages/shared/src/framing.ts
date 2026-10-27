import { z } from 'zod';

// The framing director (ADR-0004 amendment, 2026-10-27): Claude looks at source frames under a
// labelled grid and names grid cells, never pixels; code builds the crops from them.

// Columns A–P and rows 1–9: square cells on a 16:9 frame (120 px at 1080p).
export const GRID_COLUMNS = 'ABCDEFGHIJKLMNOP';
export const GRID_ROWS = 9;

// "C6:D8" (top-left : bottom-right) or one cell, "C6".
const RANGE = /^([A-P])([1-9])(?::([A-P])([1-9]))?$/;

// A part of the frame as fractions (0..1) of its width and height.
const AreaSchema = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
export type Area = z.infer<typeof AreaSchema>;

// The area a cell range covers, or null when it isn't one.
export function rangeArea(range: string): Area | null {
  const match = RANGE.exec(range.trim().toUpperCase());
  if (!match) {
    return null;
  }
  const [, c1 = 'A', r1 = '1', c2 = c1, r2 = r1] = match;
  const [a, b] = [GRID_COLUMNS.indexOf(c1), GRID_COLUMNS.indexOf(c2)];
  const [left, right] = [Math.min(a, b), Math.max(a, b)];
  const [top, bottom] = [Math.min(+r1, +r2) - 1, Math.max(+r1, +r2)];
  const columns = GRID_COLUMNS.length;
  return {
    x: left / columns,
    y: top / GRID_ROWS,
    w: (right - left + 1) / columns,
    h: (bottom - top) / GRID_ROWS,
  };
}

const CellRangeSchema = z.string().refine((r) => rangeArea(r) !== null, {
  message: 'a grid range like "C6:D8" (columns A–P, rows 1–9)',
});

// One answer per scene image, in order.
export function framingAnswerSchema(scenes: number) {
  return z.object({
    scenes: z
      .array(
        z.object({
          scene: z.number().int(),
          // The person talking: the streamer's face in their webcam, or the VTuber avatar's head and
          // shoulders. null: no cam or avatar on screen in this scene.
          cam: CellRangeSchema.nullable(),
          // What the viewer must see besides the cam (the game action, the clip being watched).
          // null: nothing in particular (the middle of the frame is fine).
          action: CellRangeSchema.nullable(),
          note: z.string(),
        }),
      )
      .length(scenes, { message: `one answer for each of the ${scenes} scenes` }),
  });
}
export type FramingAnswer = z.infer<ReturnType<typeof framingAnswerSchema>>;

// shorts/NN.framing.json: the director's framing per scene (source seconds), and the review or
// safety check feedback that asked for it (null: the scan found no cam, so it was asked first).
// Later renders of the Short reuse it: a word fix keeps mostly the same scenes.
export const FramingFileSchema = z.object({
  feedback: z.string().nullable(),
  scenes: z.array(
    z.object({
      srcStart: z.number(),
      srcEnd: z.number(),
      cam: AreaSchema.nullable(),
      action: AreaSchema.nullable(),
    }),
  ),
});
export type FramingFile = z.infer<typeof FramingFileSchema>;
export type FramingScene = FramingFile['scenes'][number];
