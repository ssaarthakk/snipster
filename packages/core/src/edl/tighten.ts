// A word range → tight source runs (product-plan §5 compile): pauses over 0.3 s become jump
// cuts, and "um"/"uh" standing alone between pauses are dropped. Cuts fall in the gap between
// words and snap to the 30 fps grid.
import type { Word } from '@snipster/shared';

const MAX_GAP_S = 0.3;
const PAD_S = 0.05;
// A kept pause (a beat before the key line) is capped at this.
const KEPT_PAUSE_S = 0.6;
const FILLER = /^(u+m+|u+h+|e+r+m*|h+m+|a+h+)$/;
const FILLER_GAP_S = 0.15;
const FPS = 30;
// Snapping may cross a neighbouring word's edge by less than half a frame.
const SNAP_SLACK_S = 0.5 / FPS;

export type Run = { readonly srcStart: number; readonly srcEnd: number; readonly words: Word[] };

const normalize = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '');

function isLoneFiller(words: readonly Word[], i: number): boolean {
  const word = words[i];
  const previous = words[i - 1];
  const next = words[i + 1];
  if (!word || !FILLER.test(normalize(word.text))) {
    return false;
  }
  const pauseBefore = !previous || word.start - previous.end >= FILLER_GAP_S;
  const pauseAfter = !next || next.start - word.end >= FILLER_GAP_S;
  return pauseBefore && pauseAfter;
}

const snapDown = (t: number) => Math.floor(t * FPS + 1e-6) / FPS;
const snapUp = (t: number) => Math.ceil(t * FPS - 1e-6) / FPS;

function toRun(all: readonly Word[], group: Word[], lead: number, tail: number): Run {
  const first = group[0];
  const last = group.at(-1);
  if (!first || !last) {
    throw new Error('Empty run');
  }
  const before = all[first.index - 1]?.end ?? 0;
  const after = all[last.index + 1]?.start ?? Number.POSITIVE_INFINITY;
  const start = Math.max(before - SNAP_SLACK_S, snapDown(Math.max(before, first.start - lead)));
  const end = Math.min(after + SNAP_SLACK_S, snapUp(Math.min(after, last.end + tail)));
  return { srcStart: Math.max(0, start), srcEnd: end, words: group };
}

// `all` is the whole transcript (indexed by word index); `from`/`to` are word indices.
export function tightenRange(
  all: readonly Word[],
  from: number,
  to: number,
  keepPauses: ReadonlySet<number>,
): Run[] {
  const range = all.slice(from, to + 1);
  const kept = range.filter((_, i) => !isLoneFiller(range, i));
  const runs: Run[] = [];
  let group: Word[] = [];
  let lead = PAD_S;
  kept.forEach((word, i) => {
    group.push(word);
    const next = kept[i + 1];
    const gap = next ? next.start - word.end : 0;
    const keep = next !== undefined && keepPauses.has(next.index);
    if (next && (keep ? gap > KEPT_PAUSE_S : gap > MAX_GAP_S)) {
      // A kept pause is split evenly across the cut; any other pause keeps only the padding.
      const tail = keep ? KEPT_PAUSE_S / 2 : PAD_S;
      runs.push(toRun(all, group, lead, tail));
      group = [];
      lead = tail;
    }
  });
  if (group.length) {
    runs.push(toRun(all, group, lead, PAD_S));
  }
  return runs;
}
