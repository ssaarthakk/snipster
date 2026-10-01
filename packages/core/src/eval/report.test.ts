import { describe, expect, it } from 'vitest';
import type { JudgedScore } from './judged.ts';
import { formatReport } from './report.ts';

const judged = (rated: number, good: number): JudgedScore => ({
  candidates: 16,
  rated,
  top3: [good, rated],
  top5: [good, rated],
  top8: [good, rated],
  agreement: [good, rated],
  byLens: [
    [good, rated],
    [0, 0],
    [0, 0],
  ],
});

const official = {
  officials: 4,
  found: 2,
  top5: 2,
  top8: 2,
  reciprocalRanks: 2,
  byPass: [2, 0, 0],
};

describe('formatReport', () => {
  const report = formatReport(
    [
      {
        id: 'pod-1',
        kind: 'podcast',
        outcome: { shorts: null, judge: null, judged: judged(4, 2), official: null, unmatched: [] },
      },
      {
        id: 'beast-1',
        kind: 'challenge',
        outcome: {
          shorts: null,
          judge: null,
          judged: judged(4, 4),
          official,
          unmatched: ['https://y/s1'],
        },
      },
      { id: 'pod-2', kind: 'podcast', outcome: { error: 'failed' } },
    ],
    '2026-09-27',
  );

  it('adds a row per video from your ratings and totals them', () => {
    expect(report).toContain(
      '| pod-1 | podcast | 4/16 | 50% (4) | 50% (4) | 50% (4) | 50% (4) | – | – |',
    );
    expect(report).toContain('| **Total** |  | 8/32 | 75% (8) |');
  });

  it('adds the official Shorts table only for videos that list Shorts', () => {
    expect(report).toContain('| beast-1 | 4 | 50% (4) |');
    expect(report).not.toContain('| pod-1 | 4 |');
    expect(report).toContain('- beast-1: https://y/s1');
  });

  it('lists failed videos', () => {
    expect(report).toContain('- pod-2: failed');
  });
});

describe('formatReport with finished Shorts', () => {
  const shorts: JudgedScore = {
    candidates: 6,
    rated: 6,
    top3: [2.5, 3],
    top5: [3.5, 5],
    top8: [4, 6],
    agreement: [5, 8],
    byLens: [],
  };
  const report = formatReport(
    [
      {
        id: 'pod-1',
        kind: 'podcast',
        outcome: { shorts, judge: null, judged: judged(4, 2), official: null, unmatched: [] },
      },
    ],
    '2026-09-29',
  );

  it('puts the finished Shorts table before the raw moments', () => {
    expect(report).toContain('| pod-1 | podcast | 6/6 | 67% (6) | 83% (3) | 63% (8) |');
    expect(report.indexOf('## Finished Shorts')).toBeLessThan(report.indexOf('## Raw moments'));
  });
});

describe('formatReport with judged Shorts', () => {
  it('shows how often the judge agrees with you and lists where it does not', () => {
    const judge = {
      compared: 5,
      agreeing: 4,
      badPassed: 1,
      likedFlagged: 0,
      disagreements: ["03 'X': you bad, gate: no failures"],
    };
    const report = formatReport(
      [
        {
          id: 'pod-1',
          kind: 'podcast',
          outcome: { shorts: null, judge, judged: judged(4, 2), official: null, unmatched: [] },
        },
      ],
      '2026-09-30',
    );
    expect(report).toContain('| pod-1 | 5 | 80% (5) | 1 | 0 |');
    expect(report).toContain("- pod-1 03 'X': you bad, gate: no failures");
  });
});
