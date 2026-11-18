// Narration placement (Phase 16a, ADR-0004). Pure. Claude anchored each line to a word, or to the
// Short's start or end; the narrate step spoke it. A word line plays in the pause after its word,
// which tightening then keeps for it; a start line gets footage before the first word (a pre-roll),
// an end line footage after the last (a tail). Under a line its words replace the stream's captions.
import {
  type CaptionWord,
  type NarrationLine,
  type RenderEdl,
  SENTENCE_END,
  type SpokenLine,
} from '@snipster/shared';
import type { Run } from './tighten.ts';

// The narrator starts this long after its anchor; lines keep this far apart.
const GAP_S = 0.15;
// The Short rings out briefly after an end line.
const TAIL_HOLD_S = 0.4;

export type Narrated = NarrationLine & { readonly spoken: SpokenLine };
// A run in the Short. 16d: a reveal's tease is blurred; a guess holds the run's last frame
// `freezeS` seconds after it.
export type Placed = {
  readonly input: number;
  readonly run: Run;
  readonly blur?: boolean;
  readonly freezeS?: number;
};
// How long a run lasts in the Short.
export const placedS = ({ run, freezeS = 0 }: Placed) => run.srcEnd - run.srcStart + freezeS;
type Voice = RenderEdl['narration'][number] & { readonly words: SpokenLine['words'] };

// The intent's lines that were spoken (a review fix may have rewritten one: it has no clip).
export function spokenLines(
  lines: readonly NarrationLine[],
  spoken: readonly SpokenLine[],
): Narrated[] {
  const byText = new Map(spoken.map((s) => [s.text, s]));
  return lines.flatMap((line) => {
    const clip = byText.get(line.text);
    return clip ? [{ ...line, spoken: clip }] : [];
  });
}

// Source seconds kept after each anchor word: its line and a beat.
export function holdsOf(lines: readonly Narrated[]): ReadonlyMap<number, number> {
  return new Map(
    lines.flatMap((l) => (typeof l.at === 'number' ? [[l.at, l.spoken.durationS + GAP_S]] : [])),
  );
}

const lineOf = (lines: readonly Narrated[], at: 'start' | 'end') =>
  lines.find((l) => l.at === at)?.spoken.durationS;

// The pre-roll and the tail, on the frame grid.
export function withEdges(placed: Placed[], lines: readonly Narrated[], fps: number): Placed[] {
  const [start, end] = [lineOf(lines, 'start'), lineOf(lines, 'end')];
  const first = placed[0];
  const opened =
    start !== undefined && first
      ? [
          {
            ...first,
            run: {
              ...first.run,
              srcStart: Math.max(0, Math.floor((first.run.srcStart - start - GAP_S) * fps) / fps),
            },
          },
          ...placed.slice(1),
        ]
      : placed;
  const last = opened.at(-1);
  const word = last?.run.words.at(-1);
  if (end === undefined || !last || !word) {
    return opened;
  }
  const tail = Math.ceil((word.end + GAP_S + end + TAIL_HOLD_S) * fps) / fps;
  const run = { ...last.run, srcEnd: Math.max(last.run.srcEnd, tail) };
  return [...opened.slice(0, -1), { ...last, run }];
}

// Where a word ends in the Short, or null when it was cut.
function outputEnd(placed: readonly Placed[], index: number): number | null {
  let offset = 0;
  for (const p of placed) {
    const word = p.run.words.find((w) => w.index === index);
    if (word) {
      return offset + Math.min(p.run.srcEnd, word.end) - p.run.srcStart;
    }
    offset += placedS(p);
  }
  return null;
}

function anchorTime(placed: readonly Placed[], at: NarrationLine['at']): number | null {
  if (at === 'start') {
    return 0;
  }
  const index = at === 'end' ? placed.at(-1)?.run.words.at(-1)?.index : at;
  const end = index === undefined ? null : outputEnd(placed, index);
  return end === null ? null : end + GAP_S;
}

// Each line from its anchor, in order. One that would overlap the line before waits for it, and
// one that would then run past the Short's end is dropped (the render step logs it).
export function placeNarration(
  placed: readonly Placed[],
  lines: readonly Narrated[],
  durationS: number,
): Voice[] {
  const timed = lines
    .flatMap((line) => {
      const start = anchorTime(placed, line.at);
      return start === null ? [] : [{ start, spoken: line.spoken }];
    })
    .sort((a, b) => a.start - b.start);
  const voices: Voice[] = [];
  for (const { start, spoken } of timed) {
    const previous = voices.at(-1);
    const at = previous ? Math.max(start, previous.start + previous.durationS + GAP_S) : start;
    if (at + spoken.durationS <= durationS + 1e-6) {
      const { file, durationS: length, words } = spoken;
      voices.push({ file, start: Math.round(at * 1000) / 1000, durationS: length, words });
    }
  }
  return voices;
}

// The stream's captions with each line's words in place of those it covers. The stream's first
// word after a line starts a new caption line.
export function narratedCaptions(
  captions: readonly CaptionWord[],
  voices: readonly Voice[],
): CaptionWord[] {
  const covered = (c: CaptionWord) =>
    voices.some((v) => c.end > v.start && c.start < v.start + v.durationS);
  const stream = captions.filter((c) => !covered(c)).map((c) => ({ ...c, voice: false }));
  const spoken = voices.flatMap((v) =>
    v.words.map((w, i) => ({
      text: w.text,
      start: v.start + w.start,
      end: v.start + w.end,
      lineStart: i === 0 || SENTENCE_END.test(v.words[i - 1]?.text ?? ''),
      voice: true,
    })),
  );
  const merged = [...stream, ...spoken].sort((a, b) => a.start - b.start);
  return merged.map(({ voice, ...word }, i) => ({
    ...word,
    lineStart: word.lineStart || merged[i - 1]?.voice !== voice,
  }));
}
