// EDL intent → render EDL (product-plan §5, ADR-0004). Pure: word ranges become tight source
// runs, runs become pieces (split at camera cuts and every few seconds for a punch-in), each piece
// gets its framing, and captions move to output time.
import {
  type AudioEvents,
  type CaptionWord,
  type EdlIntent,
  outputFps,
  type Piece,
  type RenderEdl,
  SENTENCE_END,
  type Shots,
  type SpokenLine,
  spokenAfter,
  type Word,
} from '@snipster/shared';
import { EdlError } from '../errors.ts';
import { censorWord } from './censor.ts';
import {
  holdsOf,
  type Narrated,
  narratedCaptions,
  type Placed,
  placedS,
  placeNarration,
  spokenLines,
  withEdges,
} from './narration.ts';
import { type Frame, frameFor } from './reframe.ts';
import { steadyFramings } from './steady.ts';
import { type Run, tightenRange } from './tighten.ts';

const MIN_S = 12;
const MAX_S = 60;
// Research: something changes on screen every 2–4 s.
const MAX_STILL_S = 4;
const PUNCH_IN = 1.1;
// The last word rings out briefly instead of cutting off on its final syllable.
const END_HOLD_S = 0.4;
// Camera cuts this close to a piece edge are not worth a separate piece.
const SLIVER_S = 0.5;
const LINE_GAP_S = 0.25;
// A guess holds its frame for its narration line (which starts a beat into the hold) and half a
// second after it, or this long without one.
const FREEZE_MIN_S = 1.5;
const FREEZE_PAD_S = 0.6;
const MIN_CAPTION_CONFIDENCE = 0.45;

export type CompileInput = {
  readonly intent: EdlIntent;
  readonly words: readonly Word[];
  readonly events: AudioEvents['events'];
  readonly shots: Shots;
  readonly frame: Frame;
  // The job's spoken narration lines (narration.json); the intent's lines are found by text.
  readonly narration: readonly SpokenLine[];
  // The source's length (s): no run plays past it.
  readonly sourceS: number;
};

type Span = { srcStart: number; srcEnd: number };

function placedRuns(input: CompileInput, lines: readonly Narrated[], fps: number): Placed[] {
  const { intent, words, events } = input;
  // A guess's line plays in its freeze, not in a kept pause.
  const holds = holdsOf(lines.filter((l) => l.at !== intent.freezeAt));
  const options = { keepPauses: new Set(intent.keepPauses), holds, events, fps };
  const tease = intent.format === 'reveal';
  const ranges = [
    ...(intent.hook ? [{ range: intent.hook, blur: tease }] : []),
    ...intent.segments.map((range) => ({ range, blur: false })),
  ];
  // A guess (16d) holds the frame after its setup's last word, on the frame grid. Never the last
  // run (checkFormat), so the ending's hold and tail keep it.
  const line = lines.find((l) => l.at === intent.freezeAt)?.spoken.durationS;
  const freezeS = Math.ceil(Math.max(FREEZE_MIN_S, (line ?? 0) + FREEZE_PAD_S) * fps) / fps;
  const extras = (run: Run, blur: boolean) => ({
    ...(blur && { blur }),
    ...(run.words.at(-1)?.index === intent.freezeAt && { freezeS }),
  });
  // Inputs are numbered after dropping ranges that were only filler.
  return ranges
    .map(({ range, blur }) => ({ runs: tightenRange(words, range, options), blur }))
    .filter(({ runs }) => runs.length > 0)
    .flatMap(({ runs, blur }, input) => runs.map((run) => ({ input, run, ...extras(run, blur) })));
}

function splitAt(span: Span, cuts: readonly number[]): Span[] {
  const inside = cuts.filter((t) => t > span.srcStart + SLIVER_S && t < span.srcEnd - SLIVER_S);
  const edges = [span.srcStart, ...inside, span.srcEnd];
  return edges.slice(1).map((end, i) => ({ srcStart: edges[i] ?? 0, srcEnd: end }));
}

// Long pieces are split at the word boundary nearest their middle, so the punch-in can alternate.
function splitLong(span: Span, words: readonly Word[]): Span[] {
  if (span.srcEnd - span.srcStart <= MAX_STILL_S) {
    return [span];
  }
  const middle = (span.srcStart + span.srcEnd) / 2;
  const [best] = words
    .map((w) => w.start)
    .filter((t) => t > span.srcStart + 1 && t < span.srcEnd - 1)
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  if (best === undefined) {
    return [span];
  }
  return [
    ...splitLong({ srcStart: span.srcStart, srcEnd: best }, words),
    ...splitLong({ srcStart: best, srcEnd: span.srcEnd }, words),
  ];
}

// A piece with only ticks has no speaker (null), which frameFor takes.
function speakerOf(span: Span, words: readonly Word[]): string | null {
  const counts = new Map<string, number>();
  for (const w of words) {
    if (!w.silent && w.start < span.srcEnd && w.end > span.srcStart) {
      counts.set(w.speaker, (counts.get(w.speaker) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export const shotAt = (shots: Shots, t: number) =>
  shots.shots.find((s) => t >= s.start && t < s.end)?.index ?? -1;

function buildPieces({ words, shots, frame }: CompileInput, placed: readonly Placed[]): Piece[] {
  const cuts = shots.shots.map((s) => s.start);
  const spans = placed.flatMap(({ input, run, blur, freezeS }) => {
    const split = splitAt(run, cuts).flatMap((s) => splitLong(s, run.words));
    return split.map((span, k) => {
      const shot = shotAt(shots, span.srcStart);
      const framing = frameFor(frame, { ...span, speaker: speakerOf(span, words), shot });
      // The freeze holds the run's last piece.
      const extras = {
        ...(blur && { blur }),
        ...(freezeS && k === split.length - 1 && { freezeS }),
      };
      return { input, ...span, shot, framing, extras };
    });
  });
  const pieces: Piece[] = [];
  steadyFramings(spans).forEach(({ input, srcStart, srcEnd, shot, framing, extras }, i) => {
    const previous = pieces.at(-1);
    // Alternate the punch-in within one camera shot and layout; reset it at a camera cut. An
    // action Short pushes in on its beats instead (edl/beats.ts).
    const sameShot =
      previous !== undefined && spans[i - 1]?.shot === shot && previous.layout === framing.layout;
    const zoom = !frame.gameFirst && sameShot && previous.zoom === 1 ? PUNCH_IN : 1;
    pieces.push({ input, srcStart, srcEnd, ...framing, zoom, ...extras });
  });
  return pieces;
}

function captionsOf(intent: EdlIntent, placed: readonly Placed[]) {
  const captions: CaptionWord[] = [];
  let offset = 0;
  let thumbnailS: number | null = null;
  for (const p of placed) {
    const { run } = p;
    for (const word of run.words) {
      const start = offset + Math.max(0, word.start - run.srcStart);
      const end = offset + Math.min(run.srcEnd, word.end) - run.srcStart;
      const previous = captions.at(-1);
      const lineStart =
        !previous || SENTENCE_END.test(previous.text) || start - previous.end > LINE_GAP_S;
      const text = censorWord(word.text);
      // Unsure words (a language switch, mumbling) would show wrong text: better no caption. A
      // reveal's tease shows none either: they would spell out the payoff. A tick has no words.
      if (!p.blur && !word.silent && word.confidence >= MIN_CAPTION_CONFIDENCE) {
        captions.push({ text, start, end, lineStart });
      }
      // Never a reveal's blurred tease.
      if (!p.blur && word.index === intent.thumbnailWord && thumbnailS === null) {
        thumbnailS = start;
      }
    }
    offset += placedS(p);
  }
  return { captions, thumbnailS: thumbnailS ?? Math.min(1, offset), durationS: offset };
}

// Lets the Short end a beat after its last word (never into the next spoken one).
function holdEnding(placed: Placed[], words: readonly Word[], fps: number): Placed[] {
  const last = placed.at(-1);
  const word = last?.run.words.at(-1);
  if (!last || !word) {
    return placed;
  }
  const next = spokenAfter(words, word.index)?.start ?? Number.POSITIVE_INFINITY;
  const held = Math.ceil(Math.min(next, word.end + END_HOLD_S) * fps) / fps;
  const run = { ...last.run, srcEnd: Math.max(last.run.srcEnd, Math.min(held, next)) };
  return [...placed.slice(0, -1), { ...last, run }];
}

export function compileIntent(input: CompileInput): RenderEdl {
  const fps = outputFps(input.frame.fps);
  const lines = spokenLines(input.intent.narration, input.narration);
  const held = holdEnding(placedRuns(input, lines, fps), input.words, fps);
  // The end hold, a pad or a narration tail can pass the last word of the source (often the last
  // word of a live cut): the run stops on the source's last whole frame instead.
  const sourceEnd = Math.floor(input.sourceS * fps - 1e-6) / fps;
  const placed = withEdges(held, lines, fps).map((p) => ({
    ...p,
    run: { ...p.run, srcEnd: Math.min(p.run.srcEnd, sourceEnd) },
  }));
  const { captions, thumbnailS, durationS } = captionsOf(input.intent, placed);
  const voices = placeNarration(placed, lines, durationS);
  if (durationS < MIN_S || durationS > MAX_S) {
    throw new EdlError(
      `The Short would last ${durationS.toFixed(1)} s (allowed ${MIN_S}–${MAX_S} s)`,
    );
  }
  const inputs = [...new Set(placed.map((p) => p.input))].map((i) => {
    const runs = placed.filter((p) => p.input === i).map((p) => p.run);
    return {
      srcStart: Math.min(...runs.map((r) => r.srcStart)),
      srcEnd: Math.max(...runs.map((r) => r.srcEnd)),
    };
  });
  return {
    source: { width: input.frame.width, height: input.frame.height },
    fps,
    action: input.frame.gameFirst === true,
    inputs,
    pieces: buildPieces(input, placed),
    captions: narratedCaptions(captions, voices),
    hookText: input.intent.hookText,
    hookWhite: input.intent.hookWhite ?? [],
    narration: voices.map(({ words: _words, ...line }) => line),
    overlays: [],
    durationS: Math.round(durationS * 1000) / 1000,
    thumbnailS,
    meta: input.intent.meta,
  };
}
