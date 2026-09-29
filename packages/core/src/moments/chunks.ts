// Long streams (4–10 h) are too long for one discovery call: a 2.6 h podcast is already ~137K
// tokens. Above 2.5 h the transcript is split into ~2 h parts that overlap by 10 minutes, so a
// moment at a boundary is seen whole by one part; merge then removes duplicates across parts.
import type { Sentence, SentenceRange } from '@snipster/shared';

const SINGLE_MAX_S = 2.5 * 3600;
const PART_S = 2 * 3600;
const OVERLAP_S = 10 * 60;

export function discoveryParts(sentences: readonly Sentence[]): SentenceRange[] {
  const last = sentences.at(-1);
  if (!last || last.end <= SINGLE_MAX_S) {
    return [{ from: 0, to: Math.max(0, sentences.length - 1) }];
  }
  const parts: SentenceRange[] = [];
  let start = 0;
  while (start < last.end) {
    const end = start + PART_S;
    const from = sentences.findIndex((s) => s.end > start);
    const lastInside = sentences.findLastIndex((s) => s.start < end);
    parts.push({ from, to: lastInside });
    if (end >= last.end) {
      break;
    }
    start = end - OVERLAP_S;
  }
  return parts;
}
