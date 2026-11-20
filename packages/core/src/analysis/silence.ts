// Silence gets an index (Phase 17, ADR-0004): every stretch of 3 s or more without speech becomes
// silent sentences of at most 10 s, each a run of about 1 s ticks that Claude can pick like words.
// Pure.
import type { Span, Word } from '@snipster/shared';
import { ms } from '../media/sections.ts';

// A word before transcript.json numbers it.
export type Unnumbered = Omit<Word, 'index'>;

const MIN_GAP_S = 3;
const MAX_PART_S = 10;
const TICK_S = 1;

// n equal parts, their edges rounded to the ms so that neighbours meet exactly.
function split({ start, end }: Span, n: number): Span[] {
  const at = (k: number) => ms(start + ((end - start) * k) / n);
  return Array.from({ length: n }, (_, k) => ({ start: at(k), end: at(k + 1) }));
}

// The stretches without speech: before the first sentence, between sentences and after the last.
function gaps(spoken: readonly Span[], durationS: number): Span[] {
  const found: Span[] = [];
  let from = 0;
  for (const next of [...spoken, { start: durationS, end: durationS }]) {
    if (next.start - from >= MIN_GAP_S) {
      found.push({ start: from, end: next.start });
    }
    from = Math.max(from, next.end);
  }
  return found;
}

const tick = ({ start, end }: Span): Unnumbered => ({
  text: '',
  start,
  end,
  confidence: 1,
  speaker: '',
  silent: true,
});

const partsOf = (span: Span, size: number) =>
  split(span, Math.max(1, Math.round((span.end - span.start) / size)));

// `spoken`: the spoken sentences' spans in time order. One tick list per silent sentence.
export function silentSentences(spoken: readonly Span[], durationS: number): Unnumbered[][] {
  return gaps(spoken, durationS).flatMap((gap) =>
    split(gap, Math.ceil((gap.end - gap.start) / MAX_PART_S)).map((part) =>
      partsOf(part, TICK_S).map(tick),
    ),
  );
}
