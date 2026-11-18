import { describe, expect, it } from 'vitest';
import { percentile, scoreShorts } from './research-score.ts';

const NOW = new Date('2026-11-18T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const video = (id: string, views: number, extra: object = {}) => ({
  id,
  title: id,
  channel: 'C',
  channelId: 'ch',
  publishedAt: hoursAgo(24),
  durationS: 30,
  views,
  likes: 0,
  comments: 0,
  ...extra,
});

describe('percentile', () => {
  it('does rank a value among all, ties in the middle', () => {
    expect([1, 2, 3].map((v) => percentile(v, [1, 2, 3]))).toEqual([0, 0.5, 1]);
    expect(percentile(2, [2, 2])).toBe(0.5);
    expect(percentile(5, [5])).toBe(1);
  });
});

describe('scoreShorts', () => {
  it('does rank a fresh Short with the same views above an old one', () => {
    const scored = scoreShorts(
      [video('old', 1e6, { publishedAt: hoursAgo(600) }), video('new', 1e6)],
      new Map(),
      NOW,
    );
    expect(scored.map((s) => s.id)).toEqual(['new', 'old']);
    expect(scored[0]).toMatchObject({ ageH: 24, url: 'https://www.youtube.com/shorts/new' });
  });

  it('does rank an outlier for its channel above its channel’s usual views', () => {
    const avg = new Map([
      ['small', 1_000],
      ['big', 1_000_000],
    ]);
    const scored = scoreShorts(
      [
        video('usual', 500_000, { channelId: 'big' }),
        video('outlier', 500_000, { channelId: 'small' }),
      ],
      avg,
      NOW,
    );
    expect(scored.map((s) => s.id)).toEqual(['outlier', 'usual']);
    expect(scored[0]?.score).toBe(65);
  });
});
