import type { Judgments, Rating } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { rate, ratingFor, scoreJudged } from './judged.ts';

const span = (start: number, end: number) => [{ start, end }];
const entry = (start: number, end: number, rating: Rating) => ({
  spans: span(start, end),
  rating,
  note: '',
  ratedAt: '2026-09-27T12:00:00Z',
});

describe('ratingFor', () => {
  const judgments: Judgments = { ratings: [entry(100, 140, 'good')] };

  it('gives a new candidate the rating of the same moment', () => {
    expect(ratingFor(span(98, 138), judgments)?.rating).toBe('good');
  });

  it('does not rate a candidate that only partly covers a rated moment', () => {
    expect(ratingFor(span(120, 180), judgments)).toBeUndefined();
  });
});

describe('rate', () => {
  it('replaces the rating of the same moment and keeps the others', () => {
    const judgments = { ratings: [entry(0, 30, 'bad'), entry(100, 140, 'good')] };
    const updated = rate(judgments, entry(101, 140, 'ok'));
    expect(updated.ratings.map((r) => r.rating)).toEqual(['bad', 'ok']);
  });
});

describe('scoreJudged', () => {
  it('scores the top 5 and 8, ranking agreement and each lens from rated candidates only', () => {
    // Ranked best first: good, bad, (unrated), ok, good, …
    const ranked = [
      { spans: span(0, 30), lenses: ['story' as const] },
      { spans: span(100, 130), lenses: ['emotion' as const] },
      { spans: span(200, 230), lenses: ['story' as const] },
      { spans: span(300, 330), lenses: ['shorts' as const, 'story' as const] },
      { spans: span(400, 430), lenses: ['emotion' as const] },
      { spans: span(500, 530), lenses: ['story' as const] },
    ];
    const judgments = {
      ratings: [
        entry(0, 30, 'good'),
        entry(100, 130, 'bad'),
        entry(300, 330, 'ok'),
        entry(400, 430, 'good'),
        entry(500, 530, 'bad'),
      ],
    };
    expect(scoreJudged(ranked, judgments)).toEqual({
      candidates: 6,
      rated: 5,
      top3: [1, 2],
      top5: [2.5, 4],
      top8: [2.5, 5],
      // Values 1, 0, –, ½, 1, 0. Agreeing: 1>0, 1>½, 1>0, ½>0, 1>0. Disagreeing: 0<½, 0<1, ½<1.
      agreement: [5, 8],
      byLens: [
        [1.5, 3],
        [1, 2],
        [0.5, 1],
      ],
    });
  });
});
