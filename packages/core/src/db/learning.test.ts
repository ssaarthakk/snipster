import type { PostStats, StyleProfile } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { insertJob, jobStyleVersions, setJobStyleVersion } from './jobs.ts';
import { openDb } from './open.ts';
import { insertPost } from './posts.ts';
import { listPostStats, savePostStats } from './stats.ts';
import {
  activeStyleVersion,
  addStyleVersion,
  listStyleVersions,
  setActiveStyle,
} from './styles.ts';

const stats = (views: number, final = false): PostStats => ({
  views,
  engagedViews: views / 2,
  avgViewPct: 80,
  avgViewS: 20,
  likes: 10,
  subsGained: 1,
  final,
  capturedAt: '2026-10-05T00:00:00.000Z',
});

const profile = (notes: string): StyleProfile => {
  const spread = { p25: 1, median: 2, p75: 3 };
  return {
    niche: 'streamers',
    builtAt: '2026-10-01T00:00:00.000Z',
    references: [],
    stats: {
      lengthS: spread,
      cutsPer10s: spread,
      wordsPerSecond: spread,
      firstWordS: spread,
      pauseS: spread,
    },
    momentTypes: [],
    hookPatterns: [],
    titlePatterns: [],
    notes,
    examples: [],
  };
};

const NOW = new Date('2026-10-20T00:00:00Z');

describe('post stats', () => {
  it('keeps the latest numbers of each post', () => {
    const db = openDb(':memory:');
    insertJob(db, { id: 'j1', url: 'u', sourceId: null });
    const post = insertPost(db, {
      jobId: 'j1',
      nn: '01',
      niche: 'streamers',
      slotAt: '2026-10-01T19:00:00.000Z',
      title: 'T',
    });
    savePostStats(db, post.id, stats(100));
    savePostStats(db, post.id, stats(250, true));
    expect(listPostStats(db)).toEqual(new Map([[post.id, stats(250, true)]]));
  });
});

describe('style versions', () => {
  it('makes a new version the active one of its niche', () => {
    const db = openDb(':memory:');
    const first = addStyleVersion(
      db,
      { niche: 'streamers', basedOn: 20, profile: profile('a') },
      NOW,
    );
    const second = addStyleVersion(
      db,
      { niche: 'streamers', basedOn: 26, profile: profile('b') },
      NOW,
    );
    addStyleVersion(db, { niche: 'vtubers', basedOn: 21, profile: profile('v') }, NOW);
    expect(activeStyleVersion(db, 'streamers')?.id).toBe(second.id);
    expect(listStyleVersions(db).filter((v) => v.active)).toHaveLength(2);
    expect(listStyleVersions(db).find((v) => v.id === first.id)?.profile.notes).toBe('a');
  });

  it('rolls back to an older version, or to the checked-in profile', () => {
    const db = openDb(':memory:');
    const first = addStyleVersion(
      db,
      { niche: 'streamers', basedOn: 20, profile: profile('a') },
      NOW,
    );
    addStyleVersion(db, { niche: 'streamers', basedOn: 26, profile: profile('b') }, NOW);
    expect(setActiveStyle(db, 'streamers', first.id)).toBe(true);
    expect(activeStyleVersion(db, 'streamers')?.id).toBe(first.id);
    expect(setActiveStyle(db, 'streamers', null)).toBe(true);
    expect(activeStyleVersion(db, 'streamers')).toBeNull();
  });

  it('refuses a version of another niche or one that does not exist', () => {
    const db = openDb(':memory:');
    const vtubers = addStyleVersion(
      db,
      { niche: 'vtubers', basedOn: 20, profile: profile('v') },
      NOW,
    );
    expect(setActiveStyle(db, 'streamers', vtubers.id)).toBe(false);
    expect(setActiveStyle(db, 'streamers', 'missing')).toBe(false);
    expect(activeStyleVersion(db, 'vtubers')?.id).toBe(vtubers.id);
  });

  it('remembers which version each job was designed with', () => {
    const db = openDb(':memory:');
    insertJob(db, { id: 'j1', url: 'a', sourceId: null });
    insertJob(db, { id: 'j2', url: 'b', sourceId: null });
    setJobStyleVersion(db, 'j1', 'v1');
    expect(jobStyleVersions(db)).toEqual(
      new Map([
        ['j1', 'v1'],
        ['j2', null],
      ]),
    );
  });
});
