// Finds where an official Short came from in the full episode (product-plan §13). Word 4-grams of
// the Short are looked up in the episode, and runs of hits become source spans. Cuts and a teaser
// placed first just give several spans.
import type { Span, Word } from '@snipster/shared';

const N = 4;
// A 4-gram that occurs more often ("you know what I") says nothing about position.
const MAX_OCCURRENCES = 3;
// One misheard word breaks 4 n-grams (a gap of ~5); an editor's cut removes at least a phrase.
const MAX_GAP_WORDS = 8;
const MIN_HITS = 3;
const MIN_COVERAGE = 0.5;

const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

type ClipMatch = { readonly coverage: number; readonly spans: Span[] };

type Hit = { readonly clip: number; readonly episode: number };

const ngramPositions = (tokens: readonly string[]) =>
  Map.groupBy(
    Array.from({ length: Math.max(0, tokens.length - N + 1) }, (_, k) => k),
    (k) => tokens.slice(k, k + N).join(' '),
  );

const clipPositions = (group: readonly Hit[]) => [
  ...new Set(group.flatMap((h) => Array.from({ length: N }, (_, k) => h.clip + k))),
];

// A Short can appear twice in its episode (a cold open repeats the best part). Keep a copy only
// when it adds words not matched yet: largest first, and the later copy on a tie, because the
// cold open is the repeat.
function distinct(groups: readonly Hit[][]): Hit[][] {
  const covered = new Set<number>();
  const byStart = (g: readonly Hit[]) => g[0]?.episode ?? 0;
  const sorted = [...groups].sort((a, b) => b.length - a.length || byStart(b) - byStart(a));
  const kept = sorted.filter((group) => {
    const positions = clipPositions(group);
    const fresh = positions.filter((p) => !covered.has(p)).length > positions.length / 2;
    if (fresh) {
      for (const p of positions) {
        covered.add(p);
      }
    }
    return fresh;
  });
  return kept.sort((a, b) => byStart(a) - byStart(b));
}

function groupHits(hits: readonly Hit[]): Hit[][] {
  const groups: Hit[][] = [];
  for (const hit of [...hits].sort((a, b) => a.episode - b.episode)) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (group && last && hit.episode - last.episode <= MAX_GAP_WORDS) {
      group.push(hit);
    } else {
      groups.push([hit]);
    }
  }
  return groups.filter((group) => group.length >= MIN_HITS);
}

// Returns null when less than half of the Short is found: it was cut from another video.
export function matchClip(
  clipWords: readonly string[],
  episode: readonly Word[],
): ClipMatch | null {
  const clip = clipWords.map(normalize).filter(Boolean);
  const tokens = episode.flatMap((word) => {
    const text = normalize(word.text);
    return text ? [{ text, word }] : [];
  });
  const positions = ngramPositions(tokens.map((t) => t.text));
  const hits: Hit[] = [];
  for (let j = 0; j + N <= clip.length; j++) {
    const found = positions.get(clip.slice(j, j + N).join(' ')) ?? [];
    if (found.length <= MAX_OCCURRENCES) {
      hits.push(...found.map((episodeAt) => ({ clip: j, episode: episodeAt })));
    }
  }
  const groups = distinct(groupHits(hits));
  const covered = new Set(groups.flatMap(clipPositions));
  const coverage = clip.length ? covered.size / clip.length : 0;
  if (coverage < MIN_COVERAGE) {
    return null;
  }
  const spans = groups.flatMap((group) => {
    const first = tokens[group[0]?.episode ?? 0]?.word;
    const last = tokens[(group.at(-1)?.episode ?? 0) + N - 1]?.word;
    return first && last ? [{ start: first.start, end: last.end }] : [];
  });
  return { coverage: Math.round(coverage * 100) / 100, spans };
}
