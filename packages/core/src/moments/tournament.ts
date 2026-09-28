// S7: Swiss-style pairwise tournament (product-plan §6 S7). Pure: pairing, A/B order and scoring.
// Claude's verdicts come in through `resolveWinner`; the step (steps/rank.ts) does the calls.

type Standing = {
  readonly id: string;
  // Merge score: breaks ties in points.
  readonly seed: number;
  readonly points: number;
  readonly opponents: readonly string[];
  readonly hadBye: boolean;
};

// `a` is shown to Claude as "A". Which candidate that is, is random, against position bias.
export type Pairing = { readonly a: string; readonly b: string };
export type Round = { readonly pairs: readonly Pairing[]; readonly bye: string | null };
type Outcome = Pairing & { readonly winner: string | null };

const MAX_ROUNDS = 4;
const TIE = 0.5;

// mulberry32 seeded from an FNV-1a hash: a rerun asks the same pairs in the same order.
export function seededRandom(seed: string): () => number {
  let state = [...seed].reduce(
    (hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0,
    2166136261,
  );
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const roundsFor = (count: number) => (count < 2 ? 0 : Math.min(MAX_ROUNDS, count - 1));

export const standingsOf = (candidates: readonly { id: string; score: number }[]): Standing[] =>
  candidates.map((c) => ({ id: c.id, seed: c.score, points: 0, opponents: [], hadBye: false }));

export const ranked = (standings: readonly Standing[]): Standing[] =>
  [...standings].sort((x, y) => y.points - x.points || y.seed - x.seed || x.id.localeCompare(y.id));

export function pairRound(standings: readonly Standing[], random: () => number): Round {
  const pool = ranked(standings);
  const bye =
    pool.length % 2 ? ([...pool].reverse().find((s) => !s.hadBye) ?? pool.at(-1)) : undefined;
  const players = pool.filter((s) => s !== bye);
  const pairs: Pairing[] = [];
  while (players.length > 1) {
    const first = players.shift();
    // Closest in standings that it has not met yet; a rematch only when nothing else is left.
    const index = Math.max(
      0,
      players.findIndex((p) => first && !first.opponents.includes(p.id)),
    );
    const [second] = players.splice(index, 1);
    if (first && second) {
      pairs.push(random() < 0.5 ? { a: first.id, b: second.id } : { a: second.id, b: first.id });
    }
  }
  return { pairs, bye: bye?.id ?? null };
}

// `reversed` is the answer when the same pair was asked again with A and B swapped (close calls).
// If the two answers disagree, the model was following position, not content: a tie.
export function resolveWinner(
  pair: Pairing,
  answer: 'A' | 'B',
  reversed?: 'A' | 'B',
): string | null {
  const winner = answer === 'A' ? pair.a : pair.b;
  if (reversed === undefined) {
    return winner;
  }
  return (reversed === 'A' ? pair.b : pair.a) === winner ? winner : null;
}

export function applyRound(
  standings: readonly Standing[],
  round: Round,
  outcomes: readonly Outcome[],
): Standing[] {
  return standings.map((s) => {
    if (s.id === round.bye) {
      return { ...s, points: s.points + TIE, hadBye: true };
    }
    const played = outcomes.find((o) => o.a === s.id || o.b === s.id);
    if (!played) {
      return s;
    }
    const opponent = played.a === s.id ? played.b : played.a;
    return {
      ...s,
      points: s.points + (played.winner === null ? TIE : played.winner === s.id ? 1 : 0),
      opponents: [...s.opponents, opponent],
    };
  });
}
