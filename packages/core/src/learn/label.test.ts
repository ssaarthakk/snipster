import { MIN_TO_LEARN } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { labelPosts, shouldLearn } from './label.ts';

// Post p<i>, published on day i, with i% average view and 100 engaged views.
const scored = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    post: { id: `p${i}`, slotAt: new Date(Date.UTC(2026, 6, 1 + i)).toISOString() },
    stats: { avgViewPct: i, engagedViews: 100 },
  }));

const labelled = (labels: ReturnType<typeof labelPosts>, label: string) =>
  labels.filter((l) => l.label === label).map((l) => l.post.id);

describe('labelPosts', () => {
  it('labels nothing under the minimum', () => {
    expect(labelPosts(scored(MIN_TO_LEARN - 1))).toEqual([]);
  });

  it('labels the top quarter winners and the bottom quarter losers by average view', () => {
    const labels = labelPosts(scored(20));
    expect(labelled(labels, 'winner')).toEqual(['p19', 'p18', 'p17', 'p16', 'p15']);
    expect(labelled(labels, 'loser')).toEqual(['p4', 'p3', 'p2', 'p1', 'p0']);
  });

  it('breaks a tie in average view by engaged views', () => {
    const tied = scored(20).map((r, i) => ({
      ...r,
      stats: { avgViewPct: 50, engagedViews: i === 3 ? 999 : 100 - i },
    }));
    expect(labelled(labelPosts(tied), 'winner')[0]).toBe('p3');
  });

  it('only uses the latest 60 Shorts', () => {
    const labels = labelPosts(scored(64));
    expect(labels.some((l) => ['p0', 'p1', 'p2', 'p3'].includes(l.post.id))).toBe(false);
    expect(labelled(labels, 'winner')).toHaveLength(15);
  });
});

describe('shouldLearn', () => {
  const now = new Date('2026-10-20T00:00:00Z');
  const ready = { finals: 20, newSince: 5, lastVersionAt: null, now };

  it('learns once there are enough Shorts with final stats', () => {
    expect(shouldLearn(ready)).toBe(true);
    expect(shouldLearn({ ...ready, finals: 19 })).toBe(false);
  });

  it('waits a week after the last version and for 5 new Shorts', () => {
    const lastWeek = '2026-10-14T00:00:00Z';
    expect(shouldLearn({ ...ready, lastVersionAt: lastWeek })).toBe(false);
    expect(shouldLearn({ ...ready, lastVersionAt: '2026-10-12T00:00:00Z' })).toBe(true);
    expect(shouldLearn({ ...ready, newSince: 4 })).toBe(false);
  });

  it('learns now when asked, still only with enough Shorts', () => {
    const asked = { ...ready, newSince: 0, lastVersionAt: '2026-10-19T00:00:00Z', force: true };
    expect(shouldLearn(asked)).toBe(true);
    expect(shouldLearn({ ...asked, finals: 19 })).toBe(false);
  });
});
