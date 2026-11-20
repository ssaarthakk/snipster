// An action Short (Phase 13): the game carries it, not the streamer's talking, so it is framed
// game-first. Pure: game sounds and speechless stretches are merged and measured inside the pieces.
import { type AudioEvents, GAME_EVENTS, type Word } from '@snipster/shared';

const MIN_SPEECHLESS_S = 1;
// ponytail: hand-set share; tune on the first GTA Shorts.
const ACTION_SHARE = 0.25;

type Span = { readonly start: number; readonly end: number };
type Piece = { readonly srcStart: number; readonly srcEnd: number };

// Gaps between words, and every tick (silence indexed like a word, Phase 17).
function speechless(words: readonly Word[]): Span[] {
  const gaps = words.slice(1).flatMap((next, i) => {
    const end = words[i]?.end ?? next.start;
    return next.start - end > MIN_SPEECHLESS_S ? [{ start: end, end: next.start }] : [];
  });
  return [...gaps, ...words.filter((w) => w.silent)];
}

// Seconds of the piece that any span covers, overlaps counted once.
function coveredIn(piece: Piece, spans: readonly Span[]): number {
  const clipped = spans
    .map((s) => ({ start: Math.max(s.start, piece.srcStart), end: Math.min(s.end, piece.srcEnd) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  let covered = 0;
  let reach = piece.srcStart;
  for (const s of clipped) {
    covered += Math.max(0, s.end - Math.max(s.start, reach));
    reach = Math.max(reach, s.end);
  }
  return covered;
}

export function isAction(
  pieces: readonly Piece[],
  words: readonly Word[],
  events: AudioEvents['events'],
): boolean {
  const spans = [...speechless(words), ...events.filter((e) => GAME_EVENTS.includes(e.label))];
  const total = pieces.reduce((sum, p) => sum + p.srcEnd - p.srcStart, 0);
  const covered = pieces.reduce((sum, p) => sum + coveredIn(p, spans), 0);
  return total > 0 && covered / total >= ACTION_SHARE;
}
