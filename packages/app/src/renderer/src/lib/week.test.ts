import type { PostState } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { byDay, dayKey, weekStrip } from './week.ts';

const local = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute);
const post = (at: Date, niche = 'streamers', state: PostState = 'scheduled') => ({
  slotAt: at.toISOString(),
  niche,
  state,
});

describe('weekStrip', () => {
  it('counts the next seven days’ posts, per channel', () => {
    const posts = [
      post(local(4, 21, 30)),
      post(local(4, 21, 30), 'vtubers'),
      post(local(5, 2, 30)),
      post(local(5, 6, 30), 'streamers', 'cancelled'),
      post(local(12, 2, 30)),
    ];
    const days = weekStrip(posts, local(4, 15));
    expect(days).toHaveLength(7);
    expect(days[0]).toMatchObject({ key: dayKey(local(4, 0)), label: 'Today', date: 4, total: 2 });
    expect(days[0]?.niches).toEqual({ streamers: 1, vtubers: 1 });
    expect(days[1]).toMatchObject({ label: 'Mon', date: 5, total: 1 });
    expect(days[6]).toMatchObject({ label: 'Sat', date: 10, total: 0 });
  });
});

describe('byDay', () => {
  it('groups posts by local day in time order, oldest day first', () => {
    const groups = byDay([post(local(5, 6, 30)), post(local(4, 21, 30)), post(local(5, 2, 30))]);
    expect(groups.map((g) => [g.key, g.posts.map((p) => p.slotAt)])).toEqual([
      [dayKey(local(4, 0)), [local(4, 21, 30).toISOString()]],
      [dayKey(local(5, 0)), [local(5, 2, 30).toISOString(), local(5, 6, 30).toISOString()]],
    ]);
  });
});
