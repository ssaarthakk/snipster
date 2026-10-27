// The "stable camera" rule (product-plan §9): framing decided per piece flickers (2026-10-27: 15
// of the 34 framing holds were a layout jumping back and forth), so the Short's pieces are steadied
// together. Pure, in three passes:
// 1. A blurred full frame in a Short with a cam panel was a cam the scan missed: it takes the
//    stream framing of the nearest piece that has one (same shot first).
// 2. In a shot where the cam shows, every piece uses the cam layout.
// 3. A layout that lasts under MIN_RUN_S takes the framing of its longer neighbour.
import type { Framing } from './reframe.ts';

export type FramedSpan = {
  readonly srcStart: number;
  readonly srcEnd: number;
  readonly shot: number;
  readonly framing: Framing;
};

const MIN_RUN_S = 3;

type Item = { readonly span: FramedSpan; framing: Framing };

// The piece nearest to `i` where the scan found the cam, one in the same shot first (earlier one on
// a tie). Only pieces framed for the cam themselves lend it, so borrowed crops never chain.
function nearestStream(items: readonly Item[], i: number, sameShotOnly: boolean): Item | null {
  const shot = items[i]?.span.shot;
  const [best] = items
    .map((item, j) => ({ item, j }))
    .filter(({ item }) => item.span.framing.layout === 'stream')
    .filter(({ item }) => !sameShotOnly || item.span.shot === shot)
    .sort(
      (a, b) =>
        Number(a.item.span.shot !== shot) - Number(b.item.span.shot !== shot) ||
        Math.abs(a.j - i) - Math.abs(b.j - i) ||
        a.j - b.j,
    );
  return best?.item ?? null;
}

type Run = { readonly first: number; readonly last: number; readonly seconds: number };

function runsOf(items: readonly Item[]): Run[] {
  const runs: Run[] = [];
  items.forEach((item, i) => {
    const seconds = item.span.srcEnd - item.span.srcStart;
    const previous = runs.at(-1);
    if (previous && items[previous.last]?.framing.layout === item.framing.layout) {
      runs[runs.length - 1] = { ...previous, last: i, seconds: previous.seconds + seconds };
    } else {
      runs.push({ first: i, last: i, seconds });
    }
  });
  return runs;
}

// ponytail: a short run borrows its neighbour's crops even across a camera cut (a 0.6 s "shot" on
// a stream is usually a flash, not a new scene); the review's reframe (director) catches the rest.
function absorbShortRuns(items: Item[]): void {
  for (;;) {
    const runs = runsOf(items);
    const shortest = runs
      .map((run, k) => ({ run, k }))
      .filter(({ run }) => run.seconds < MIN_RUN_S)
      .sort((a, b) => a.run.seconds - b.run.seconds)[0];
    if (!shortest || runs.length < 2) {
      return;
    }
    const left = runs[shortest.k - 1];
    const right = runs[shortest.k + 1];
    const useLeft = left !== undefined && (right === undefined || left.seconds >= right.seconds);
    const donor = useLeft ? items[left.last] : right && items[right.first];
    for (let i = shortest.run.first; i <= shortest.run.last; i++) {
      const item = items[i];
      if (item && donor) {
        item.framing = donor.framing;
      }
    }
  }
}

export function steadyFramings<T extends FramedSpan>(spans: readonly T[]): T[] {
  const items: Item[] = spans.map((span) => ({ span, framing: span.framing }));
  items.forEach((item, i) => {
    if (item.framing.layout === 'fallback') {
      item.framing = nearestStream(items, i, false)?.framing ?? item.framing;
    }
  });
  items.forEach((item, i) => {
    if (item.framing.layout !== 'stream') {
      item.framing = nearestStream(items, i, true)?.framing ?? item.framing;
    }
  });
  absorbShortRuns(items);
  return spans.map((span, i) => ({ ...span, framing: items[i]?.framing ?? span.framing }));
}
