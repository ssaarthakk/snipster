import { describe, expect, it } from 'vitest';
import {
  applyRound,
  pairRound,
  ranked,
  resolveWinner,
  roundsFor,
  seededRandom,
  standingsOf,
} from './tournament.ts';

const players = (count: number) =>
  standingsOf(Array.from({ length: count }, (_, i) => ({ id: `c${i + 1}`, score: 100 - i })));

const ids = (pair: { a: string; b: string }) => [pair.a, pair.b].sort();

describe('pairRound', () => {
  it('pairs neighbours in the standings and gives an odd count one bye', () => {
    const round = pairRound(players(5), seededRandom('job'));
    expect(round.pairs.map(ids)).toEqual([
      ['c1', 'c2'],
      ['c3', 'c4'],
    ]);
    expect(round.bye).toBe('c5');
  });

  it('avoids rematches', () => {
    const played = players(4).map((s) =>
      s.id === 'c1' || s.id === 'c2' ? { ...s, opponents: [s.id === 'c1' ? 'c2' : 'c1'] } : s,
    );
    expect(pairRound(played, seededRandom('job')).pairs.map(ids)).toEqual([
      ['c1', 'c3'],
      ['c2', 'c4'],
    ]);
  });

  it('shows the same pairs in the same A/B order for the same seed, and mixes the order', () => {
    const first = pairRound(players(16), seededRandom('job-1'));
    expect(pairRound(players(16), seededRandom('job-1'))).toEqual(first);
    const betterShownFirst = first.pairs.filter((p) => p.a < p.b).length;
    expect(betterShownFirst).toBeGreaterThan(0);
    expect(betterShownFirst).toBeLessThan(first.pairs.length);
  });
});

describe('resolveWinner', () => {
  const pair = { a: 'c7', b: 'c2' };

  it('maps A and B back to the candidate shown in that position', () => {
    expect(resolveWinner(pair, 'A')).toBe('c7');
    expect(resolveWinner(pair, 'B')).toBe('c2');
  });

  it('keeps a winner that also wins with the order reversed, and ties a flip', () => {
    expect(resolveWinner(pair, 'A', 'B')).toBe('c7');
    expect(resolveWinner(pair, 'A', 'A')).toBeNull();
  });
});

describe('applyRound and ranked', () => {
  it('scores wins, ties and byes, then orders by points and merge score', () => {
    const standings = players(5);
    const round = {
      pairs: [
        { a: 'c1', b: 'c2' },
        { a: 'c4', b: 'c3' },
      ],
      bye: 'c5',
    };
    const after = applyRound(standings, round, [
      { a: 'c1', b: 'c2', winner: 'c2' },
      { a: 'c4', b: 'c3', winner: null },
    ]);
    expect(ranked(after).map((s) => [s.id, s.points])).toEqual([
      ['c2', 1],
      ['c3', 0.5],
      ['c4', 0.5],
      ['c5', 0.5],
      ['c1', 0],
    ]);
    expect(after.find((s) => s.id === 'c1')?.opponents).toEqual(['c2']);
  });
});

describe('roundsFor', () => {
  it('plays up to 4 rounds and none for a single candidate', () => {
    expect([1, 2, 3, 16].map(roundsFor)).toEqual([0, 1, 2, 4]);
  });
});
