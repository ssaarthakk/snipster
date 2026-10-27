// What the framing director looks at (ADR-0004 amendment): one source frame per scene of a Short,
// under a labelled grid (columns A–P, rows 1–9), with the Short's current crops drawn on it (red:
// the cam panel, blue: the content). Pure ffmpeg args, run with cwd = the job folder (fonts/).
import { type Box, GRID_COLUMNS, GRID_ROWS, type Piece, type Shots } from '@snipster/shared';
import { shotAt } from '../edl/compile.ts';

const FRAME_W = 1280;
// More scenes cost Claude more images; a Short rarely has more real scene changes.
const MAX_SCENES = 6;

type Size = { readonly width: number; readonly height: number };

const LABEL =
  'fontfile=fonts/Montserrat-ExtraBold.ttf:fontsize=18:fontcolor=yellow:box=1:boxcolor=black@0.65';

function labels(): string[] {
  const columns = [...GRID_COLUMNS].flatMap((c, i) =>
    ['4', 'h-26'].map((y) => `drawtext=${LABEL}:text='${c}':x=w*${i}/16+w/32-6:y=${y}`),
  );
  const rows = Array.from({ length: GRID_ROWS }, (_, i) =>
    ['4', 'w-20'].map((x) => `drawtext=${LABEL}:text='${i + 1}':x=${x}:y=h*${i}/9+h/18-10`),
  ).flat();
  return [...columns, ...rows];
}

const outline = (box: Box, size: Size, color: string) =>
  `drawbox=x=iw*${(box.x / size.width).toFixed(4)}:y=ih*${(box.y / size.height).toFixed(4)}` +
  `:w=iw*${(box.w / size.width).toFixed(4)}:h=ih*${(box.h / size.height).toFixed(4)}` +
  `:color=${color}:t=4`;

// The piece's crops as the stream layout orders them: [content, cam]; a single crop is content.
function overlays(crops: readonly Box[], size: Size): string[] {
  const [content, cam] = crops;
  return [
    ...(content ? [outline(content, size, 'deepskyblue')] : []),
    ...(cam ? [outline(cam, size, 'red')] : []),
  ];
}

export function gridFrameArgs(
  video: string,
  seekS: number,
  crops: readonly Box[],
  size: Size,
  output: string,
): string[] {
  const filters = [
    `scale=${FRAME_W}:-2`,
    `drawgrid=w=iw/${GRID_COLUMNS.length}:h=ih/${GRID_ROWS}:t=1:c=white@0.5`,
    ...overlays(crops, size),
    ...labels(),
  ];
  return [
    ...['-v', 'error', '-y', '-ss', seekS.toFixed(3), '-i', video],
    ...['-frames:v', '1', '-vf', filters.join(','), '-q:v', '3', output],
  ];
}

export type Scene = {
  readonly srcStart: number;
  readonly srcEnd: number;
  // The source time its image shows (the middle of its longest piece), and that piece's crops.
  readonly atS: number;
  readonly crops: readonly Box[];
};

function sceneOf(pieces: readonly Piece[]): Scene {
  const longest = [...pieces].sort((a, b) => b.srcEnd - b.srcStart - (a.srcEnd - a.srcStart))[0];
  return {
    srcStart: Math.min(...pieces.map((p) => p.srcStart)),
    srcEnd: Math.max(...pieces.map((p) => p.srcEnd)),
    atS: longest ? (longest.srcStart + longest.srcEnd) / 2 : 0,
    crops: longest?.crops ?? [],
  };
}

// The Short's pieces grouped by camera shot, in order; more than MAX_SCENES groups are merged into
// that many runs of neighbouring groups.
export function scenesOf(pieces: readonly Piece[], shots: Shots): Scene[] {
  const groups: Piece[][] = [];
  for (const piece of pieces) {
    const last = groups.at(-1);
    const previous = last?.at(-1);
    if (last && previous && shotAt(shots, previous.srcStart) === shotAt(shots, piece.srcStart)) {
      last.push(piece);
    } else {
      groups.push([piece]);
    }
  }
  const per = Math.ceil(groups.length / MAX_SCENES);
  const merged = Array.from({ length: Math.ceil(groups.length / per) }, (_, i) =>
    groups.slice(i * per, (i + 1) * per).flat(),
  );
  return merged.map(sceneOf);
}
