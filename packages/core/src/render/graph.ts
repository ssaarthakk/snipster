// Render EDL → one ffmpeg command for a 1080×1920 Short (product-plan §6 S9). Pure builders;
// ffmpeg runs with cwd = the job folder, so every path is relative (no Windows `C\:` escaping).
import type { Box, MusicBed, PanKey, Piece, RenderEdl } from '@snipster/shared';
import { PUNCH } from '../edl/beats.ts';
import { even } from '../edl/reframe.ts';
import type { VideoAt } from '../media/sections.ts';
import {
  type AudioSource,
  audioChains,
  audioInputArgs,
  finishChains,
  type Loudness,
} from './audio.ts';
import { musicChains } from './music.ts';

const W = 1080;
const H = 1920;
// A reveal's tease (16d): the payoff shows, too blurred to read until it plays again clear.
const TEASE_BLUR = 'boxblur=20:2';

export type Encoder = 'h264_nvenc' | 'libx264';
export type RenderFiles = {
  readonly ass: string;
  readonly fontsDir: string;
  readonly output: string;
  // The clean copy (16e): the same cut without captions, hook text, narration, music or loudnorm,
  // for compilations once the source is gone.
  readonly clean: string;
  // Each EDL input's video file and where in it the input starts (media/sections.ts locate).
  readonly videos: readonly VideoAt[];
  // The sound (the 48 kHz wav when left out).
  readonly audio?: AudioSource;
  // The music bed (16b), when the music step gave this Short one.
  readonly music?: MusicBed;
};

// The punch-in: the same crop, zoomed around its center.
export function zoomed(box: Box, zoom: number): Box {
  const w = even(box.w / zoom);
  const h = even(box.h / zoom);
  return { x: Math.round(box.x + (box.w - w) / 2), y: Math.round(box.y + (box.h - h) / 2), w, h };
}

// The stream layout's top panel keeps its crop's aspect: 1152 tall, or 1344 game-first. Panel
// heights are multiples of 16, and rounding them absorbs the crop's even-pixel rounding.
const panelHeight = (top: Box) => 16 * Math.round((W * top.h) / top.w / 16);

const crop = (b: Box, x: string | number = b.x) => `crop=${b.w}:${b.h}:${x}:${b.y}`;

// Crop x, linear between the keys, as an ffmpeg expression of the piece's time (crop evaluates x
// every frame, and setpts has already reset the piece to start at 0). Quoted: it holds commas.
function panExpr(keys: readonly PanKey[]): string {
  const expr = keys.slice(0, -1).reduceRight(
    (rest, from, i) => {
      const to = keys[i + 1] ?? from;
      const slope = (to.x - from.x) / (to.clipT - from.clipT);
      const at = slope ? `${from.x}+(t-${from.clipT.toFixed(3)})*${slope.toFixed(3)}` : from.x;
      return `if(lt(t,${to.clipT.toFixed(3)}),${at},${rest})`;
    },
    String(keys.at(-1)?.x ?? 0),
  );
  return `'${expr}'`;
}

const since = (t0: number) => (t0 < 0 ? `t+${(-t0).toFixed(3)}` : `t-${t0.toFixed(3)}`);
const smooth = (u: string) => `${u}*${u}*(3-2*${u})`;

// The zoom over the piece's time: a smoothstep rise, hold and fall from each beat (the strongest
// where pushes overlap).
function punchZoom(beats: readonly number[]): string {
  const { zoom, riseS, holdS, fallS } = PUNCH;
  const pushes = beats.map((b) => {
    const rise = `clip((${since(b)})/${riseS.toFixed(3)},0,1)`;
    const fall = `clip((${since(b + riseS + holdS)})/${fallS.toFixed(3)},0,1)`;
    return `min(${smooth(rise)},1-${smooth(fall)})`;
  });
  const amount = pushes.reduce((rest, push) => `max(${push},${rest})`);
  return `1+${(zoom - 1).toFixed(3)}*(${amount})`;
}

// crop's w/h are fixed when it starts, so the push scales every frame instead, then cuts the box's
// size back out of the middle (crop doesn't recompute its centre for a bigger frame).
// ponytail: relies on scale changing the frame size mid-stream, checked on ffmpeg 8.1; the real
// render test in steps/shorts.test.ts fails if a later ffmpeg stops allowing it.
function punchIn(box: Box, beats: readonly number[]): string {
  const z = punchZoom(beats);
  const w = `2*trunc(${box.w}*(${z})/2)`;
  const h = `2*trunc(${box.h}*(${z})/2)`;
  const centre = `${box.w}:${box.h}:'(${w}-${box.w})/2':'(${h}-${box.h})/2'`;
  return `,scale=w='${w}':h='${h}':eval=frame,crop=${centre}`;
}

// The content crop follows its pan keys, each key's box zoomed like the still crop, and pushes in
// on its beats.
function contentCrop(piece: Piece, box: Box): string {
  const keys = piece.pan?.map((k) => ({ ...k, x: zoomed({ ...box, x: k.x }, piece.zoom).x }));
  const still = zoomed(box, piece.zoom);
  const moving = keys?.length ? crop(still, panExpr(keys)) : crop(still);
  return piece.punch?.length ? moving + punchIn(still, piece.punch) : moving;
}

// Chains from [in] to [out] that turn one trimmed piece into a 1080×1920 frame.
function layoutChains(piece: Piece, n: number, input: string, output: string): string[] {
  const [a, b] = piece.crops.map((c) => zoomed(c, piece.zoom));
  const stack = (top: string, bottom: Box, topH: number) => [
    `${input}split=2[t${n}][u${n}]`,
    `[t${n}]${top},scale=${W}:${topH}[tt${n}]`,
    `[u${n}]${crop(bottom)},scale=${W}:${H - topH}[uu${n}]`,
    `[tt${n}][uu${n}]vstack${output}`,
  ];
  if (piece.layout === 'single' && a) {
    return [`${input}${crop(a)},scale=${W}:${H}${output}`];
  }
  const content = piece.crops[0];
  if (piece.layout === 'split' && a && b) {
    return stack(crop(a), b, H / 2);
  }
  if (piece.layout === 'stream' && content && b) {
    return stack(contentCrop(piece, content), b, panelHeight(content));
  }
  // Fallback: the whole frame, fitted to the width, over a blurred copy that fills the screen.
  return [
    `${input}split=2[f${n}][g${n}]`,
    `[f${n}]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=24:2[bg${n}]`,
    `[g${n}]scale=${W}:-2[fg${n}]`,
    `[bg${n}][fg${n}]overlay=(W-w)/2:(H-h)/2${output}`,
  ];
}

export function videoChains(edl: RenderEdl, files: RenderFiles): string[] {
  const perInput = edl.inputs.map((_, i) => edl.pieces.filter((p) => p.input === i).length);
  const splits = perInput.flatMap((count, i) => {
    const outs = Array.from({ length: count }, (_, k) => `[v${i}_${k}]`).join('');
    return count ? [`[${i}:v]split=${count}${outs}`] : [];
  });
  const used = perInput.map(() => 0);
  const pieces = edl.pieces.flatMap((piece, n) => {
    const k = used[piece.input] ?? 0;
    used[piece.input] = k + 1;
    const base = edl.inputs[piece.input]?.srcStart ?? 0;
    const trim = `trim=start=${(piece.srcStart - base).toFixed(3)}:end=${(piece.srcEnd - base).toFixed(3)}`;
    return [
      `[v${piece.input}_${k}]${trim},setpts=PTS-STARTPTS[r${n}]`,
      ...layoutChains(piece, n, `[r${n}]`, `[l${n}]`),
      `[l${n}]${piece.blur ? `${TEASE_BLUR},` : ''}fps=${edl.fps},format=yuv420p,setsar=1` +
        `${piece.freezeS ? `,tpad=stop_mode=clone:stop_duration=${piece.freezeS.toFixed(3)}` : ''}[vp${n}]`,
    ];
  });
  const labels = edl.pieces.map((_, n) => `[vp${n}]`).join('');
  return [
    ...splits,
    ...pieces,
    `${labels}concat=n=${edl.pieces.length}:v=1:a=0[vcat]`,
    '[vcat]split=2[vsub][vclean]',
    `[vsub]ass=${files.ass}:fontsdir=${files.fontsDir}[vout]`,
  ];
}

const encoderArgs = (encoder: Encoder) =>
  encoder === 'h264_nvenc'
    ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-cq', '19', '-b:v', '0']
    : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '19'];

export function renderArgs(
  edl: RenderEdl,
  files: RenderFiles,
  loudness: Loudness,
  encoder: Encoder,
): string[] {
  const videoInputs = edl.inputs.flatMap((input, i) => {
    const video = files.videos[i] ?? { file: 'source.mp4', seekS: input.srcStart };
    return [
      ...['-ss', video.seekS.toFixed(3), '-t', (input.srcEnd - input.srcStart).toFixed(3)],
      ...['-i', video.file],
    ];
  });
  // The track comes after the video, the audio cuts and the narration clips; ffmpeg loops it from
  // its start and musicChains trims the Short's offset off, so a track shorter than it still works.
  const bed = files.music;
  const music = bed
    ? musicChains(edl, bed, 2 * edl.inputs.length + edl.narration.length, Number(loudness.input_i))
    : null;
  const graph = [
    ...videoChains(edl, files),
    ...audioChains(edl, edl.inputs.length, files.audio?.prep ?? null, 'aclean'),
    ...(music ?? []),
    ...finishChains(edl, loudness, music ? 'abed' : 'acat'),
  ].join(';');
  return [
    ...[
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      ...videoInputs,
      ...audioInputArgs(edl, files.audio),
      ...(music && bed ? ['-stream_loop', '-1', '-i', bed.file] : []),
    ],
    ...['-filter_complex', graph],
    ...[
      ['[vout]', '[aout]', files.output],
      ['[vclean]', '[aclean]', files.clean],
    ].flatMap(([video = '', audio = '', file = '']) => [
      ...['-map', video, '-map', audio],
      ...encoderArgs(encoder),
      ...['-r', String(edl.fps), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k'],
      ...['-movflags', '+faststart', file],
    ]),
  ];
}

export const thumbnailArgs = (short: string, atS: number, output: string) => [
  ...['-y', '-hide_banner', '-loglevel', 'error', '-ss', atS.toFixed(3), '-i', short],
  ...['-frames:v', '1', '-q:v', '2', output],
];
