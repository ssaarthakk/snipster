import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  activeStyleVersion,
  addStyleVersion,
  insertJob,
  insertPost,
  listAlerts,
  listStyleVersions,
  openDb,
  type Runner,
  saveChannel,
  savePostStats,
  saveSource,
  setActiveStyle,
  setJobStatus,
  setJobStyleVersion,
  updatePost,
} from '@snipster/core';
import type { DaemonEvent } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLearner } from './learner.ts';
import { readProfile, styleFor } from './style.ts';

let root = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'snipster-learn-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const NOW = new Date('2026-11-01T12:00:00Z');
const pattern = (name: string) => ({ pattern: name, example: `"${name}"` });
const ANSWER = {
  momentTypes: ['rage', 'chat', 'food'],
  hookPatterns: ['scream', 'question', 'claim'].map(pattern),
  titlePatterns: ['name + verb', 'emoji', 'question'].map(pattern),
  notes: 'Learned from your own Shorts.',
  examples: [1, 2, 3].map((reference) => ({ reference, why: `because ${reference}` })),
};

// Claude's side: records each prompt and answers with ANSWER (or fails).
function claude(fail = false) {
  const prompts: string[] = [];
  const run: Runner = async (_command, _args, options) => {
    prompts.push(options?.input ?? '');
    if (fail) {
      return { code: 1, stdout: '', stderr: 'boom' };
    }
    const event = { type: 'result', is_error: false, structured_output: ANSWER };
    return { code: 0, stdout: `${JSON.stringify(event)}\n`, stderr: '' };
  };
  return { run, prompts };
}

// A Short's files as the pipeline leaves them: the render EDL and the design intent.
async function shortFiles(dir: string, nn: string) {
  await mkdir(join(dir, 'shorts'), { recursive: true });
  const edl = {
    source: { width: 1920, height: 1080 },
    inputs: [{ srcStart: 0, srcEnd: 20 }],
    pieces: [],
    captions: ['he', 'lost', 'it'].map((text, i) => ({
      text,
      start: i,
      end: i + 1,
      lineStart: i === 0,
    })),
    hookText: `hook ${nn}`,
    durationS: 22,
    thumbnailS: 1,
    meta: { title: `Short ${nn}`, description: '', hashtags: [] },
  };
  const intent = {
    skip: null,
    hook: null,
    segments: [{ from: 0, to: 2 }],
    hookText: null,
    keepPauses: [],
    meta: edl.meta,
    thumbnailWord: 0,
    why: `chosen ${nn}`,
  };
  await writeFile(join(dir, 'shorts', `${nn}.edl.json`), JSON.stringify(edl));
  await writeFile(join(dir, 'shorts', `${nn}.intent.json`), JSON.stringify(intent));
}

// A connected streamers channel with `count` published Shorts from one CaseOh job, all with final
// stats: Short NN has NN% average view.
async function world(count: number, fail = false) {
  const db = openDb(':memory:');
  saveChannel(db, { niche: 'streamers', channelId: 'UCs', title: 'Peaks', refreshToken: 'r' });
  const source = saveSource(db, {
    name: 'CaseOh',
    channelUrl: 'https://www.twitch.tv/caseoh_',
    niche: 'streamers',
    allowed: true,
    post: true,
    cam: null,
  });
  insertJob(db, { id: 'j1', url: 'https://www.twitch.tv/videos/1', sourceId: source.id });
  setJobStatus(db, 'j1', 'done');
  for (let i = 1; i <= count; i += 1) {
    const nn = String(i).padStart(2, '0');
    await shortFiles(join(root, 'j1'), nn);
    const slotAt = new Date(Date.UTC(2026, 9, i)).toISOString();
    const post = insertPost(db, {
      jobId: 'j1',
      nn,
      niche: 'streamers',
      slotAt,
      title: `Short ${nn}`,
    });
    updatePost(db, post.id, { state: 'published', videoId: `vid${nn}` });
    savePostStats(db, post.id, {
      views: 1000 * i,
      engagedViews: 500 * i,
      avgViewPct: i,
      avgViewS: 10,
      likes: i,
      subsGained: 0,
      final: true,
      capturedAt: NOW.toISOString(),
    });
  }
  const { run, prompts } = claude(fail);
  const events: DaemonEvent[] = [];
  const learn = createLearner({
    db,
    now: () => NOW,
    publish: (e) => events.push(e),
    run,
    jobDir: (job) => join(root, job.id),
    logDir: root,
  });
  return { db, learn, prompts, events };
}

describe('the learner', () => {
  it('learns a new active style from the channel’s winners once 20 Shorts are final', async () => {
    const { db, learn, prompts, events } = await world(20);
    await learn();
    const version = activeStyleVersion(db, 'streamers');
    expect(version?.basedOn).toBe(20);
    expect(version?.profile.notes).toBe('Learned from your own Shorts.');
    // Winners are the top quarter: Shorts 20, 19, 18, 17, 16.
    expect(version?.profile.examples.map((e) => e.url)).toEqual([
      'https://www.youtube.com/shorts/vid20',
      'https://www.youtube.com/shorts/vid19',
      'https://www.youtube.com/shorts/vid18',
    ]);
    expect(prompts[0]).toContain('[1] WINNER · CaseOh · 20% average view');
    expect(prompts[0]).toContain('Transcript: he lost it');
    expect(prompts[0]).toContain('Why it was chosen: chosen 01');
    expect(listAlerts(db)[0]?.message).toContain('new streamers style');
    expect(events).toContainEqual({ type: 'changed', what: 'stats' });
  });

  it('does nothing before 20 Shorts have final stats', async () => {
    const { db, learn, prompts } = await world(19);
    await learn({ niche: 'streamers', force: true });
    expect(listStyleVersions(db)).toEqual([]);
    expect(prompts).toEqual([]);
  });

  it('learns now when asked, starting from the active version', async () => {
    const { db, learn, prompts } = await world(20);
    const base = await readProfile('streamers');
    addStyleVersion(
      db,
      { niche: 'streamers', basedOn: 20, profile: { ...base, notes: 'v1 notes' } },
      NOW,
    );
    await learn();
    expect(prompts).toEqual([]);
    await learn({ niche: 'streamers', force: true });
    expect(prompts[0]).toContain('v1 notes');
    expect(listStyleVersions(db)).toHaveLength(2);
  });

  it('does not learn again right after you roll back', async () => {
    const { db, learn, prompts } = await world(20);
    await learn();
    setActiveStyle(db, 'streamers', null);
    await learn();
    expect(prompts).toHaveLength(1);
    expect(activeStyleVersion(db, 'streamers')).toBeNull();
  });

  it('still learns now when asked while another run is going', async () => {
    const { db, learn } = await world(20);
    await Promise.all([learn(), learn({ niche: 'streamers', force: true })]);
    expect(listStyleVersions(db)).toHaveLength(2);
  });

  it('does not ask Claude with fewer than 3 winners whose files are left', async () => {
    const { learn, prompts } = await world(20);
    for (const nn of ['20', '19', '18']) {
      await rm(join(root, 'j1', 'shorts', `${nn}.edl.json`));
    }
    await learn();
    expect(prompts).toEqual([]);
  });

  it('keeps the active version when Claude fails', async () => {
    const { db, learn } = await world(20, true);
    await expect(learn()).rejects.toThrow();
    expect(listStyleVersions(db)).toEqual([]);
  });
});

// A learned version, and a job designed with it whose `count` Shorts were each `pct`% watched.
async function learnedWith(db: ReturnType<typeof openDb>, pct: number, count = 10) {
  const base = await readProfile('streamers');
  const version = addStyleVersion(db, { niche: 'streamers', basedOn: 20, profile: base }, NOW);
  insertJob(db, { id: 'j2', url: 'https://www.twitch.tv/videos/2', sourceId: null });
  setJobStyleVersion(db, 'j2', version.id);
  for (let i = 1; i <= count; i += 1) {
    const nn = String(i).padStart(2, '0');
    const slotAt = new Date(Date.UTC(2026, 9, 20 + i)).toISOString();
    const post = insertPost(db, { jobId: 'j2', nn, niche: 'streamers', slotAt, title: nn });
    updatePost(db, post.id, { state: 'published', videoId: `v2-${nn}` });
    const numbers = { views: 100, engagedViews: 50, avgViewPct: pct, avgViewS: 10, likes: 0 };
    savePostStats(db, post.id, { ...numbers, subsGained: 0, final: true, capturedAt: slotAt });
  }
  return version;
}

describe('judging the newest learned version', () => {
  // world(20): the checked-in profile's Shorts average 10.5% watched.
  it('rolls back to the previous style when its Shorts were watched less, with an alert', async () => {
    const { db, learn, events } = await world(20);
    await learnedWith(db, 5);
    await learn();
    expect(activeStyleVersion(db, 'streamers')).toBeNull();
    expect(listAlerts(db)[0]?.message).toBe(
      'Rolled back the streamers style: its Shorts were 5% watched, against 11% before.',
    );
    expect(events).toContainEqual({ type: 'changed', what: 'stats' });
  });

  it('keeps it when its Shorts were watched as much or more', async () => {
    const { db, learn } = await world(20);
    const version = await learnedWith(db, 50);
    await learn();
    expect(activeStyleVersion(db, 'streamers')?.id).toBe(version.id);
  });

  it('waits until it has 10 Shorts with final stats', async () => {
    const { db, learn } = await world(20);
    const version = await learnedWith(db, 5, 9);
    await learn();
    expect(activeStyleVersion(db, 'streamers')?.id).toBe(version.id);
  });

  it('never overrides picking it again by hand after a rollback', async () => {
    const { db, learn } = await world(20);
    const version = await learnedWith(db, 5);
    await learn();
    setActiveStyle(db, 'streamers', version.id);
    await learn();
    expect(activeStyleVersion(db, 'streamers')?.id).toBe(version.id);
  });
});

describe('styleFor', () => {
  it('uses the active version, or the checked-in profile without one', async () => {
    const db = openDb(':memory:');
    const base = await readProfile('vtubers');
    expect(await styleFor(db, 'vtubers')).toEqual({ profile: base, versionId: null });
    const version = addStyleVersion(
      db,
      { niche: 'vtubers', basedOn: 20, profile: { ...base, notes: 'mine' } },
      NOW,
    );
    expect(await styleFor(db, 'vtubers')).toEqual({
      profile: version.profile,
      versionId: version.id,
    });
  });
});
