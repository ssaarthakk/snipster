// A word range → tight source runs (product-plan §5 compile): pauses over 0.3 s become jump
// cuts, and "um"/"uh" standing alone between pauses are dropped. Cuts fall in the gap between
// words and snap to the output frame grid. A game sound (crash, explosion, siren) is the cause of the
// reaction, so the cut starts on one just before the range and never jump-cuts one in a pause.
// Ticks (silence, Phase 17) at a range's edges play; between spoken words they are that pause.
import {
  type AudioEvents,
  GAME_EVENT_LEAD_S,
  GAME_EVENTS,
  interiorTick,
  type SentenceRange,
  spokenAfter,
  spokenBefore,
  type Word,
} from '@snipster/shared';

const MAX_GAP_S = 0.3;
const PAD_S = 0.05;
// A kept pause (a beat before the key line) is capped at this.
const KEPT_PAUSE_S = 0.6;
const FILLER = /^(u+m+|u+h+|e+r+m*|h+m+|a+h+)$/;
const FILLER_GAP_S = 0.15;

export type Run = { readonly srcStart: number; readonly srcEnd: number; readonly words: Word[] };
type Events = AudioEvents['events'];
type TightenOptions = {
  readonly keepPauses: ReadonlySet<number>;
  // Seconds of the pause after these words that stay, for a narration line (edl/narration.ts).
  readonly holds: ReadonlyMap<number, number>;
  readonly events: Events;
  // The output frame rate: cuts snap to its frames.
  readonly fps: number;
};

const normalize = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '');

function isLoneFiller(words: readonly Word[], i: number): boolean {
  const word = words[i];
  const previous = spokenBefore(words, i);
  const next = spokenAfter(words, i);
  if (!word || !FILLER.test(normalize(word.text))) {
    return false;
  }
  const pauseBefore = !previous || word.start - previous.end >= FILLER_GAP_S;
  const pauseAfter = !next || next.start - word.end >= FILLER_GAP_S;
  return pauseBefore && pauseAfter;
}

type Edges = { readonly lead: number; readonly tail: number };

function toRun(all: readonly Word[], group: Word[], { lead, tail }: Edges, fps: number): Run {
  const first = group[0];
  const last = group.at(-1);
  if (!first || !last) {
    throw new Error('Empty run');
  }
  const snapDown = (t: number) => Math.floor(t * fps + 1e-6) / fps;
  const snapUp = (t: number) => Math.ceil(t * fps - 1e-6) / fps;
  // Snapping may cross a neighbouring word's edge by less than half a frame.
  const slack = 0.5 / fps;
  const before = spokenBefore(all, first.index)?.end ?? 0;
  const after = spokenAfter(all, last.index)?.start ?? Number.POSITIVE_INFINITY;
  const start = Math.max(before - slack, snapDown(Math.max(before, first.start - lead)));
  const end = Math.min(after + slack, snapUp(Math.min(after, last.end + tail)));
  return { srcStart: Math.max(0, start), srcEnd: end, words: group };
}

// The padding, or a lead that starts the cut on a game sound ending up to 3 s before the first word.
function leadIn(events: Events, first: Word): number {
  const starts = events
    .filter((e) => e.start < first.start && e.end >= first.start - GAME_EVENT_LEAD_S)
    .map((e) => e.start);
  if (!starts.length) {
    return PAD_S;
  }
  return Math.max(
    PAD_S,
    first.start - Math.max(Math.min(...starts), first.start - GAME_EVENT_LEAD_S),
  );
}

// Where a game sound in the pause between two words ends, or null when none sounds in it.
function heldUntil(events: Events, word: Word, next: Word): number | null {
  const ends = events.filter((e) => e.start < next.start && e.end > word.end).map((e) => e.end);
  return ends.length ? Math.min(next.start, Math.max(...ends)) : null;
}

// The pause between two kept words as a cut, or null when it stays in. A narration line keeps its
// length of the pause; a game sound plays out before the cut; a kept pause is split evenly across
// it; any other pause keeps only the padding.
function cutBetween(word: Word, next: Word, game: Events, options: TightenOptions) {
  const { keepPauses, holds } = options;
  const hold = holds.get(word.index);
  if (hold !== undefined) {
    return next.start - word.end > hold + PAD_S ? { tail: hold, lead: PAD_S } : null;
  }
  const held = heldUntil(game, word, next);
  if (held !== null) {
    return next.start - held > MAX_GAP_S ? { tail: held - word.end, lead: PAD_S } : null;
  }
  if (keepPauses.has(next.index)) {
    const half = KEPT_PAUSE_S / 2;
    return next.start - word.end > KEPT_PAUSE_S ? { tail: half, lead: half } : null;
  }
  return next.start - word.end > MAX_GAP_S ? { tail: PAD_S, lead: PAD_S } : null;
}

// `all` is the whole transcript (indexed by word index); the range holds word indices.
export function tightenRange(
  all: readonly Word[],
  { from, to }: SentenceRange,
  options: TightenOptions,
): Run[] {
  const { events, fps, holds } = options;
  const range = all.slice(from, to + 1);
  const kept = range.filter(
    (_, i) => !isLoneFiller(range, i) && !interiorTick(all, { from, to }, from + i),
  );
  const game = events.filter((e) => GAME_EVENTS.includes(e.label));
  const runs: Run[] = [];
  let group: Word[] = [];
  let lead = kept[0] ? leadIn(game, kept[0]) : PAD_S;
  kept.forEach((word, i) => {
    group.push(word);
    const next = kept[i + 1];
    const cut = next ? cutBetween(word, next, game, options) : null;
    if (cut) {
      runs.push(toRun(all, group, { lead, tail: cut.tail }, fps));
      group = [];
      lead = cut.lead;
    }
  });
  const last = group.at(-1);
  if (last) {
    runs.push(toRun(all, group, { lead, tail: holds.get(last.index) ?? PAD_S }, fps));
  }
  return runs;
}
