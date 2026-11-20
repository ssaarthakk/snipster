// What the look sees (Phase 17): frames of a moment in 3×3 contact sheets of 512 px tiles, each
// stamped with its number and its source clock. Tiles are numbered 1..N, not by word index: a span
// mixes words and ticks, so Claude names a tile and code maps it to a word (ADR-0004). Pure ffmpeg
// args, run with cwd = the job folder (fonts/).
import { type Range, spreadTimes } from '../media/sections.ts';
import { clock } from '../moments/tagged-transcript.ts';

const EVERY_S = 2;
// Two sheets: more frames cost Claude more image tokens for little more to see.
const MAX_TILES = 18;
// At least two, so a sheet always stacks (xstack takes 2 inputs or more).
const MIN_TILES = 2;
const PER_ROW = 3;
const PER_SHEET = PER_ROW * PER_ROW;
const TILE_W = 512;
const TILE_H = 288;

const LABEL =
  'fontfile=fonts/Montserrat-ExtraBold.ttf:fontsize=28:fontcolor=yellow:box=1:boxcolor=black@0.65:x=8:y=8';
const FIT =
  `scale=${TILE_W}:${TILE_H}:force_original_aspect_ratio=decrease,` +
  `pad=${TILE_W}:${TILE_H}:(ow-iw)/2:(oh-ih)/2,setsar=1`;

export type Tile = {
  readonly n: number;
  readonly atS: number;
  readonly file: string;
  readonly seekS: number;
};

// One frame every 2 s of the moment's spans; a longer moment is sampled evenly.
export function tileTimes(spans: readonly Range[]): number[] {
  const total = spans.reduce((sum, s) => sum + (s.end - s.start), 0);
  const count = Math.min(MAX_TILES, Math.max(MIN_TILES, Math.round(total / EVERY_S)));
  return spreadTimes(spans, count);
}

// Tile numbers 1..count split evenly over as few sheets of 9 as hold them.
export function sheetsOf(count: number): number[][] {
  const size = Math.ceil(count / Math.ceil(count / PER_SHEET));
  const numbers = Array.from({ length: count }, (_, i) => i + 1);
  return Array.from({ length: Math.ceil(count / size) }, (_, i) =>
    numbers.slice(i * size, (i + 1) * size),
  );
}

const stamp = (tile: Tile) => `#${tile.n} ${clock(tile.atS).replaceAll(':', '\\:')}`;

export function sheetArgs(tiles: readonly Tile[], output: string): string[] {
  const inputs = tiles.flatMap((t) => ['-ss', t.seekS.toFixed(3), '-i', t.file]);
  const fitted = tiles.map((t, i) => `[${i}:v]${FIT},drawtext=${LABEL}:text='${stamp(t)}'[t${i}]`);
  const layout = tiles
    .map((_, i) => `${(i % PER_ROW) * TILE_W}_${Math.floor(i / PER_ROW) * TILE_H}`)
    .join('|');
  const stack = `${tiles.map((_, i) => `[t${i}]`).join('')}xstack=inputs=${tiles.length}:layout=${layout}:fill=black[out]`;
  return [
    ...['-v', 'error', '-y', ...inputs],
    ...['-filter_complex', [...fitted, stack].join(';')],
    ...['-map', '[out]', '-frames:v', '1', '-q:v', '3', output],
  ];
}
