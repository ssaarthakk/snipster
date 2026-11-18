import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  activeStyleVersion,
  addStyleVersion,
  insertJob,
  insertPost,
  openDb,
  savePostStats,
  setJobStyleVersion,
  updatePost,
} from '@snipster/core';
import { SETUP_READY, type StatsResponse } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import type { ApiDeps, ApiRequest } from './api.ts';
import { handleRequest } from './api.ts';
import { readProfile } from './style.ts';

const deps = () => {
  const learning: string[] = [];
  const d: ApiDeps = {
    db: openDb(':memory:'),
    token: 'secret-token-123456',
    checks: async () => [],
    niches: () => ['streamers', 'vtubers'],
    jobFolder: (url) => url,
    jobsDir: () => '.',
    grabFrame: async () => Buffer.from(''),
    wake: () => {},
    cancel: () => {},
    startNow: () => {},
    connect: async () => 'https://accounts.google.com/x',
    connectDrive: async () => 'https://accounts.google.com/x',
    settingsSaved: () => {},
    learn: (niche) => learning.push(niche),
    heal: () => {},
    refix: () => {},
    research: async () => [],
    healing: () => false,
    setup: { state: () => SETUP_READY, retry: () => {} },
    waiting: async () => ({}),
    scheduleShort: async () => null,
    scheduleWaiting: async () => 0,
    voice: {
      state: () => ({
        installed: false,
        candidates: [],
        picked: null,
        designing: false,
        error: null,
      }),
      design: () => null,
      pick: async () => false,
    },
  };
  return { d, learning };
};

const call = (d: ApiDeps, method: string, path: string, body?: unknown) => {
  const request: ApiRequest = {
    method,
    path,
    authorization: 'Bearer secret-token-123456',
    body: body === undefined ? '' : JSON.stringify(body),
  };
  return handleRequest(request, d);
};

const NOW = new Date('2026-11-01T00:00:00Z');

// `count` published streamers Shorts with final stats (Short i has i% average view); job j1 was
// designed with `version`.
function posted(d: ApiDeps, count: number, version: string | null = null) {
  insertJob(d.db, { id: 'j1', url: 'u', sourceId: null });
  setJobStyleVersion(d.db, 'j1', version);
  for (let i = 1; i <= count; i += 1) {
    const nn = String(i).padStart(2, '0');
    const slotAt = new Date(Date.UTC(2026, 9, i)).toISOString();
    const post = insertPost(d.db, { jobId: 'j1', nn, niche: 'streamers', slotAt, title: `S${nn}` });
    updatePost(d.db, post.id, { state: 'published', videoId: `v${nn}` });
    savePostStats(d.db, post.id, {
      views: 100,
      engagedViews: 50,
      avgViewPct: i,
      avgViewS: 10,
      likes: 1,
      subsGained: 0,
      final: true,
      capturedAt: NOW.toISOString(),
    });
  }
}

describe('stats', () => {
  it('lists published Shorts with their stats, label and style version', async () => {
    const { d } = deps();
    posted(d, 20, 'v1');
    insertPost(d.db, { jobId: 'j1', nn: '99', niche: 'streamers', slotAt: 'x', title: 'Not yet' });
    const body = (await call(d, 'GET', '/stats')).body as StatsResponse;
    expect(body.rows).toHaveLength(20);
    expect(body.rows.find((r) => r.videoId === 'v20')).toMatchObject({
      styleVersion: 'v1',
      label: 'winner',
      stats: { avgViewPct: 20 },
    });
    expect(body.rows.find((r) => r.videoId === 'v01')?.label).toBe('loser');
  });

  it('says where the safety check left each published Short, and what it flagged', async () => {
    const { d } = deps();
    const root = await mkdtemp(join(tmpdir(), 'snipster-stats-'));
    await mkdir(join(root, 'u', 'shorts'), { recursive: true });
    const entry = (nn: string, verdict: string, kinds: string[]) => ({
      nn,
      candidateId: `c${nn}`,
      error: null,
      judge: { verdict, summary: 's', failures: kinds.map((kind) => ({ kind, detail: 'd' })) },
    });
    const shorts = [entry('01', 'post', []), entry('02', 'hold', ['framing', 'framing', 'title'])];
    await writeFile(join(root, 'u', 'shorts', 'judged.json'), JSON.stringify({ shorts }));
    posted({ ...d, jobsDir: () => root }, 3);
    const body = (await call({ ...d, jobsDir: () => root }, 'GET', '/stats')).body as StatsResponse;
    expect(body.rows.map((r) => [r.videoId, r.gate, r.heldFor])).toEqual([
      ['v01', 'cleared', []],
      ['v02', 'held', ['framing', 'title']],
      ['v03', null, []],
    ]);
  });

  it('sums up each style version, starting with the checked-in profile', async () => {
    const { d } = deps();
    const base = await readProfile('streamers');
    const version = addStyleVersion(d.db, { niche: 'streamers', basedOn: 20, profile: base }, NOW);
    posted(d, 4, version.id);
    setJobStyleVersion(d.db, 'j1', null);
    expect(
      ((await call(d, 'GET', '/stats')).body as StatsResponse).versions.find(
        (v) => v.niche === 'vtubers',
      )?.shorts,
    ).toBe(0);
    setJobStyleVersion(d.db, 'j1', version.id);
    const { versions } = (await call(d, 'GET', '/stats')).body as StatsResponse;
    expect(versions.filter((v) => v.niche === 'streamers')).toMatchObject([
      { id: version.id, active: true, shorts: 4, avgViewPct: 2.5 },
      { id: null, active: false, shorts: 0, avgViewPct: null },
    ]);
    expect(versions.find((v) => v.niche === 'vtubers')).toMatchObject({
      id: null,
      active: true,
      shorts: 0,
    });
  });

  it('rolls a channel back to an older style, and refuses an unknown one', async () => {
    const { d } = deps();
    const base = await readProfile('streamers');
    addStyleVersion(d.db, { niche: 'streamers', basedOn: 20, profile: base }, NOW);
    const back = await call(d, 'PUT', '/styles/streamers/active', { versionId: null });
    expect(back.status).toBe(204);
    expect(activeStyleVersion(d.db, 'streamers')).toBeNull();
    expect((await call(d, 'PUT', '/styles/streamers/active', { versionId: 'nope' })).status).toBe(
      404,
    );
    expect((await call(d, 'PUT', '/styles/streamers/active', {})).status).toBe(400);
  });

  it('learns now only once the channel has enough Shorts with final stats', async () => {
    const { d, learning } = deps();
    posted(d, 19);
    expect((await call(d, 'POST', '/styles/streamers/learn')).status).toBe(409);
    savePostStats(d.db, insertPublished(d), {
      views: 1,
      engagedViews: 1,
      avgViewPct: 1,
      avgViewS: 1,
      likes: 0,
      subsGained: 0,
      final: true,
      capturedAt: NOW.toISOString(),
    });
    expect((await call(d, 'POST', '/styles/streamers/learn')).status).toBe(202);
    expect(learning).toEqual(['streamers']);
  });
});

function insertPublished(d: ApiDeps) {
  const post = insertPost(d.db, {
    jobId: 'j1',
    nn: '50',
    niche: 'streamers',
    slotAt: '2026-10-30T00:00:00.000Z',
    title: 'S50',
  });
  updatePost(d.db, post.id, { state: 'published', videoId: 'v50' });
  return post.id;
}
