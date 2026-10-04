// The Posts screen's week: how many posts each of the next seven days holds, and posts by day.
import type { Post } from '@snipster/shared';

type Slotted = Pick<Post, 'slotAt' | 'niche' | 'state'>;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// A local day as "2026-10-04".
export const dayKey = (at: Date) =>
  `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;

const keyOf = (post: Slotted) => dayKey(new Date(post.slotAt));

export function weekStrip(posts: readonly Slotted[], now: Date) {
  const live = posts.filter((p) => p.state !== 'cancelled');
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const key = dayKey(day);
    const onDay = live.filter((p) => keyOf(p) === key);
    const niches: Record<string, number> = {};
    for (const p of onDay) {
      niches[p.niche] = (niches[p.niche] ?? 0) + 1;
    }
    return {
      key,
      label: i === 0 ? 'Today' : (WEEKDAYS[day.getDay()] ?? ''),
      date: day.getDate(),
      total: onDay.length,
      niches,
    };
  });
}

export function byDay<T extends Slotted>(posts: readonly T[]) {
  const sorted = [...posts].sort((a, b) => a.slotAt.localeCompare(b.slotAt));
  const keys = [...new Set(sorted.map(keyOf))];
  return keys.map((key) => ({ key, posts: sorted.filter((p) => keyOf(p) === key) }));
}
