// A compilation's Short (16e, ADR-0014): its clips are cut from the Shorts' clean copies and joined
// into the job's own 1080×1920 source, then rendered like any Short. The render EDL is built here
// (pure): one full-frame piece per clip, the narrator's line as each clip starts, and the overlays.
import type { ClipWord, CompFile, Overlay, RenderEdl, SpokenLine } from '@snipster/shared';
import { ms } from '../media/sections.ts';

const W = 1080;
const H = 1920;
const COMP_FPS = 30;
// The narrator starts this long into a clip; lines keep this far apart.
const GAP_S = 0.15;
const TITLE_Y = 170;
const SLOT_X = 40;
// Slots spread down the left side; #5 at 1280, clear of the reaction box.
const SLOT_TOP = 520;
const SLOT_STEP = 190;
const NAME_Y = 250;
const BOX_Y = 1450;

// A finished Short's own words in its clean copy's time: its captions, without the narrator's.
export function streamWords(edl: RenderEdl): ClipWord[] {
  const voiced = (t: number) =>
    edl.narration.some((v) => t >= v.start && t < v.start + v.durationS);
  return edl.captions
    .filter((c) => !voiced((c.start + c.end) / 2))
    .map(({ text, start, end }) => ({ text, start, end }));
}

// Each clip with its place in the Short, to the millisecond: an unrounded sum ended the last clip
// 2e-12 s past the joined video (probe.json's rounded length), and the render found no video there.
function placed(comp: CompFile) {
  let offset = 0;
  return comp.clips.map((clip) => {
    const start = offset;
    offset = ms(offset + clip.end - clip.start);
    return { clip, start, end: offset };
  });
}
type Placed = ReturnType<typeof placed>;

// A ranking counts down: the list on the left fills from 5 up, each slot's label as its clip starts.
function rankingSlots(clips: Placed, end: number) {
  return clips.flatMap(({ clip, start }, i): Overlay[] => {
    const rank = clips.length - i;
    const at = { x: SLOT_X, y: SLOT_TOP + (rank - 1) * SLOT_STEP, style: 'Slot' as const, rank };
    return [
      ...(start > 0 ? [{ ...at, start: 0, end: start, text: '' }] : []),
      { ...at, start, end, text: clip.label },
    ];
  });
}

export function compOverlays(comp: CompFile): Overlay[] {
  const clips = placed(comp);
  const end = clips.at(-1)?.end ?? 0;
  const perClip = clips.flatMap(({ clip, start, end: clipEnd }): Overlay[] => {
    const base = { start, end: clipEnd, x: W / 2 };
    const box = { ...base, style: 'Box' as const, text: clip.caption, y: BOX_Y };
    const name = { ...base, style: 'Name' as const, text: clip.streamer, y: NAME_Y };
    return comp.kind === 'montage' ? [box, name] : [box];
  });
  return [
    {
      start: 0,
      end,
      style: 'Title',
      text: comp.title,
      x: W / 2,
      y: TITLE_Y,
      accent: comp.titleAccent,
    },
    ...(comp.kind === 'ranking' ? rankingSlots(clips, end) : []),
    ...perClip,
  ];
}

// Each clip's line as it starts. One that would overlap the line before waits for it; one that
// would then run past the Short's end is left out.
function voices(clips: Placed, spoken: readonly SpokenLine[], durationS: number) {
  const byText = new Map(spoken.map((s) => [s.text, s]));
  const voiced: RenderEdl['narration'] = [];
  for (const { clip, start } of clips) {
    const line = clip.narration === null ? undefined : byText.get(clip.narration);
    const previous = voiced.at(-1);
    const at = Math.max(start + GAP_S, previous ? previous.start + previous.durationS + GAP_S : 0);
    if (line && at + line.durationS <= durationS) {
      voiced.push({
        file: line.file,
        start: Math.round(at * 1000) / 1000,
        durationS: line.durationS,
      });
    }
  }
  return voiced;
}

// The joined source's timeline is the Short's: input i is clip i.
export function compEdl(comp: CompFile, spoken: readonly SpokenLine[]): RenderEdl {
  const clips = placed(comp);
  const last = clips.at(-1) ?? { start: 0, end: 0 };
  const durationS = last.end;
  return {
    source: { width: W, height: H },
    fps: COMP_FPS,
    action: false,
    inputs: clips.map((t) => ({ srcStart: t.start, srcEnd: t.end })),
    pieces: clips.map((t, input) => ({
      input,
      srcStart: t.start,
      srcEnd: t.end,
      layout: 'single',
      crops: [{ x: 0, y: 0, w: W, h: H }],
      zoom: 1,
      captionY: BOX_Y,
      hookY: TITLE_Y,
    })),
    captions: [],
    hookText: null,
    narration: voices(clips, spoken, durationS),
    overlays: compOverlays(comp),
    durationS,
    // The top clip (a ranking's #1) at its middle.
    thumbnailS: (last.start + last.end) / 2,
    meta: comp.meta,
  };
}

// Cuts every clip from its clean copy and joins them: the video (no sound) into source.mp4, the
// sound into audio_48k.wav, both at the Short's frame rate and sample rate.
export function joinArgs(comp: CompFile): string[] {
  const inputs = comp.clips.flatMap((c) => [
    '-ss',
    c.start.toFixed(3),
    '-t',
    (c.end - c.start).toFixed(3),
    '-i',
    c.file,
  ]);
  const chains = comp.clips.map(
    (_, i) =>
      `[${i}:v]fps=${COMP_FPS},scale=${W}:${H},setsar=1,format=yuv420p[v${i}];` +
      `[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`,
  );
  const labels = comp.clips.map((_, i) => `[v${i}][a${i}]`).join('');
  const graph = [...chains, `${labels}concat=n=${comp.clips.length}:v=1:a=1[v][a]`].join(';');
  return [
    ...['-y', '-hide_banner', '-loglevel', 'error', ...inputs, '-filter_complex', graph],
    ...['-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', 'source.mp4'],
    ...['-map', '[a]', '-c:a', 'pcm_s16le', 'audio_48k.wav'],
  ];
}
