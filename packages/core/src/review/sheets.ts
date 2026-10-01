// Images Claude reviews a finished Short from (product-plan §6 S10): a contact sheet (a frame every
// 1.5 s, stamped with its output time), the first frame, and frames at the busiest caption lines.
// Pure ffmpeg args, run with cwd = the job folder (the bundled font is in fonts/).
import type { CaptionWord } from '@snipster/shared';

const SHEET_EVERY_S = 1.5;
const SHEET_COLUMNS = 5;
const SHEET_TILE_W = 270;
// Big enough to read captions; smaller images cost Claude fewer tokens.
const FRAME_W = 720;
const CAPTION_FRAMES = 4;
const MIN_APART_S = 1;

export const sheetRows = (durationS: number) =>
  Math.max(1, Math.ceil(Math.ceil(durationS / SHEET_EVERY_S) / SHEET_COLUMNS));

export function contactSheetArgs(video: string, durationS: number, output: string): string[] {
  const stamp =
    "drawtext=fontfile=fonts/Montserrat-ExtraBold.ttf:text='%{pts\\:hms}'" +
    ':x=4:y=4:fontsize=15:fontcolor=white:box=1:boxcolor=black@0.6';
  const tile = `tile=${SHEET_COLUMNS}x${sheetRows(durationS)}:padding=4`;
  return [
    ...['-v', 'error', '-y', '-i', video],
    ...['-vf', `fps=1/${SHEET_EVERY_S},scale=${SHEET_TILE_W}:-2,${stamp},${tile}`],
    ...['-frames:v', '1', '-q:v', '3', output],
  ];
}

export const frameArgs = (video: string, t: number, output: string) => [
  ...['-v', 'error', '-y', '-ss', t.toFixed(3), '-i', video],
  ...['-frames:v', '1', '-vf', `scale=${FRAME_W}:-2`, '-q:v', '3', output],
];

// Midpoints of the caption lines with the most words, in time order and at least 1 s apart.
// A Short with few lines is filled with evenly spaced times.
export function captionFrameTimes(captions: readonly CaptionWord[], durationS: number): number[] {
  const lines: CaptionWord[][] = [];
  for (const word of captions) {
    const line = lines.at(-1);
    if (word.lineStart || !line) {
      lines.push([word]);
    } else {
      line.push(word);
    }
  }
  const busiest = lines
    .map((line) => ({
      words: line.length,
      t: ((line[0]?.start ?? 0) + (line.at(-1)?.end ?? 0)) / 2,
    }))
    .sort((a, b) => b.words - a.words)
    .map((line) => line.t);
  const even = Array.from(
    { length: CAPTION_FRAMES },
    (_, i) => (durationS * (i + 1)) / (CAPTION_FRAMES + 1),
  );
  const picked: number[] = [];
  for (const t of [...busiest, ...even]) {
    if (picked.length < CAPTION_FRAMES && picked.every((p) => Math.abs(p - t) >= MIN_APART_S)) {
      picked.push(Math.round(t * 1000) / 1000);
    }
  }
  return picked.sort((a, b) => a - b);
}
