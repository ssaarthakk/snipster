import type { StatsRow } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { gateGroups } from './gates.ts';

const row = (overrides: Partial<StatsRow>, viewPct = 50, final = true): StatsRow => ({
  postId: 'p',
  niche: 'streamers',
  title: 't',
  slotAt: '2026-10-01T00:00:00Z',
  videoId: 'v',
  styleVersion: null,
  label: null,
  gate: 'cleared',
  heldFor: [],
  healed: false,
  stats: {
    views: viewPct * 10,
    engagedViews: 0,
    avgViewPct: viewPct,
    avgViewS: 0,
    likes: 0,
    subsGained: 0,
    final,
    capturedAt: '2026-10-08T00:00:00Z',
  },
  ...overrides,
});

describe('gateGroups', () => {
  it('averages the final stats of cleared Shorts and of held ones you approved', () => {
    const groups = gateGroups([
      row({}, 60),
      row({}, 80),
      row({}, 10, false),
      row({ gate: 'held', heldFor: ['framing'] }, 40),
      row({ healed: true }, 90),
    ]);
    expect(groups.map((g) => [g.key, g.shorts, g.avgViewPct, g.avgViews])).toEqual([
      ['cleared', 2, 70, 700],
      ['healed', 1, 90, 900],
      ['extra', 0, null, null],
      ['held', 1, 40, 400],
      ['framing', 1, 40, 400],
    ]);
  });

  it('lists a held Short under each kind it was flagged for', () => {
    const groups = gateGroups([row({ gate: 'held', heldFor: ['framing', 'title'] })]);
    expect(groups.filter((g) => g.sub).map((g) => g.key)).toEqual(['framing', 'title']);
  });
});
