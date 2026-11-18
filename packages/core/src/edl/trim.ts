// Trim and nudge in Review (16f): the Short's start or end moves by about a second, snapped to the
// nearest word, so the edit stays word-index based (ADR-0004). Only the first range's start and the
// last range's end move, never past the moment's window (the video downloaded for it).
import { checkFormat, type EdlIntent, type TrimEdit, type Word } from '@snipster/shared';

type Window = { readonly first: number; readonly last: number };

export function trimIntent(
  intent: EdlIntent,
  words: readonly Word[],
  window: Window,
  edit: TrimEdit,
): EdlIntent | string {
  const { edge, by } = edit;
  const first = intent.segments[0];
  const last = intent.segments.at(-1);
  if (!first || !last) {
    return 'the Short has no segments';
  }
  const at = edge === 'start' ? first.from : last.to;
  const time = (w: Word) => (edge === 'start' ? w.start : w.end);
  const target = (words[at] ? time(words[at]) : 0) + by;
  // Moving earlier looks before the edge, later after it: always at least one word.
  const [low, high] =
    by < 0
      ? [edge === 'start' ? window.first : last.from, at - 1]
      : [at + 1, edge === 'start' ? first.to : window.last];
  const near = (w: Word) => Math.abs(time(w) - target);
  const moved = words
    .slice(low, high + 1)
    .reduce<Word | null>((best, w) => (!best || near(w) < near(best) ? w : best), null);
  if (!moved) {
    return `the ${edge} can’t move ${by < 0 ? 'earlier' : 'later'}`;
  }
  const segments =
    edge === 'start'
      ? intent.segments.with(0, { ...first, from: moved.index })
      : intent.segments.with(-1, { ...last, to: moved.index });
  const next = { ...intent, segments };
  return checkFormat(next)[0] ?? next;
}
