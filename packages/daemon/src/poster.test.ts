import {
  insertPost,
  listAlerts,
  listChannels,
  listPosts,
  quotaUsed,
  saveSource,
  setDecision,
  updatePost,
  writeSettings,
} from '@snipster/core';
import { jsonFixture, reply } from '@snipster/core/fake-http';
import { DEFAULT_SETTINGS } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { postingTick, scheduleShort, scheduleWaiting, waitingCount } from './poster.ts';
import { states, world, youtube } from './poster-world.ts';

describe('postingTick', () => {
  it('schedules gate-passed Shorts and uploads the ones due within a day, privately with a publish time', async () => {
    const { http, requests } = youtube({});
    const { deps, db } = await world(http);
    await postingTick(deps);
    expect(states(db)).toEqual([
      ['01', '2026-10-03T12:00:00.000Z', 'uploaded'],
      ['02', '2026-10-03T19:00:00.000Z', 'uploaded'],
    ]);
    const start = requests.find((r) => r.method === 'POST' && r.url.pathname.startsWith('/upload'));
    const resource = JSON.parse(start?.body ?? '{}');
    expect(resource.status).toMatchObject({
      privacyStatus: 'private',
      publishAt: '2026-10-03T12:00:00.000Z',
    });
    expect(resource.snippet.description.startsWith('Credit: xQc — GTA')).toBe(true);
    expect(quotaUsed(db, '2026-10-03').uploads).toBe(2);
  });

  it('schedules and uploads everything at once when asked to, each public at its own slot', async () => {
    const { http } = youtube({});
    const { deps, db } = await world(http);
    const posting = { slots: ['12:00'], paused: false, uploadEarly: true };
    writeSettings(db, { ...DEFAULT_SETTINGS, posting });
    await postingTick(deps);
    expect(states(db)).toEqual([
      ['01', '2026-10-03T12:00:00.000Z', 'uploaded'],
      // Normally planned and uploaded only a day ahead.
      ['02', '2026-10-04T12:00:00.000Z', 'uploaded'],
    ]);
  });

  it('uploads nothing while posting is paused', async () => {
    const { deps, db } = await world();
    writeSettings(db, {
      ...DEFAULT_SETTINGS,
      posting: { slots: ['12:00'], paused: true, uploadEarly: false },
    });
    await postingTick(deps);
    expect(listPosts(db)).toEqual([]);
  });

  it('never posts a Short you rejected, or one whose source’s posting was turned off', async () => {
    const { deps, db, source } = await world();
    setDecision(db, { jobId: 'j1', nn: '01', decision: 'rejected' });
    await postingTick(deps);
    expect(listPosts(db).map((p) => p.nn)).toEqual(['02']);
    saveSource(db, { ...source, post: false });
    updatePost(db, listPosts(db)[0]?.id ?? '', { state: 'scheduled' });
    await postingTick(deps);
    expect(listPosts(db)[0]?.state).toBe('cancelled');
  });

  it('still posts the Shorts a source already made after you turn the source off', async () => {
    const { deps, db, source } = await world();
    saveSource(db, { ...source, allowed: false });
    await postingTick(deps);
    expect(listPosts(db).map((p) => p.nn)).toEqual(['01', '02']);
  });

  it('pauses a channel whose Google login expired and asks you to reconnect it', async () => {
    const http = youtube({ token: () => jsonFixture('youtube/invalid-grant.json', 400) }).http;
    const { deps, db, events } = await world(http);
    await postingTick(deps);
    expect(listChannels(db)[0]?.status).toBe('needs_reconnect');
    expect(listPosts(db).every((p) => p.state === 'scheduled')).toBe(true);
    expect(listAlerts(db)[0]?.message).toContain('Reconnect');
    expect(events.some((e) => e.type === 'alert')).toBe(true);
  });

  it('finds an upload whose answer was lost by its ref instead of uploading it again', async () => {
    const { http, requests } = youtube({});
    const { deps, db } = await world(http, new Date('2026-10-03T13:00:00Z'));
    await postingTick(deps);
    const [post] = listPosts(db);
    // As if the last upload of this post reached YouTube but its answer never came back.
    db.prepare(
      'UPDATE posts SET ref = ?, state = ?, video_id = NULL, attempts = 1 WHERE id = ?',
    ).run('sn-1a2b3c4d', 'scheduled', post?.id ?? '');
    const before = requests.filter((r) => r.method === 'PUT').length;
    await postingTick(deps);
    expect(listPosts(db)[0]?.videoId).toBe('lostVideo01');
    expect(requests.filter((r) => r.method === 'PUT').length).toBe(before);
  });

  it('stops uploading for the day when the quota is used up', async () => {
    const http = youtube({ upload: () => jsonFixture('youtube/quota-exceeded.json', 403) }).http;
    const { deps, db } = await world(http);
    await postingTick(deps);
    expect(listPosts(db).every((p) => p.state === 'scheduled')).toBe(true);
    expect(quotaUsed(db, '2026-10-03').uploads).toBeGreaterThanOrEqual(100);
    expect(listAlerts(db).some((a) => a.kind === 'quota')).toBe(true);
  });

  it('marks a published Short and records whether YouTube shows it as a Short', async () => {
    const { deps, db } = await world(youtube({ videos: 'video-published' }).http);
    await postingTick(deps);
    await postingTick(deps);
    expect(listPosts(db).map((p) => [p.state, p.isShort])).toEqual([
      ['published', true],
      ['published', true],
    ]);
  });

  it('asks you to publish in Studio when YouTube kept the upload private (no API audit yet)', async () => {
    const { deps, db } = await world(youtube({ videos: 'video-locked-private' }).http);
    await postingTick(deps);
    await postingTick(deps);
    expect(listPosts(db)[0]?.state).toBe('manual');
    expect(listAlerts(db).some((a) => a.message.includes('YouTube Studio'))).toBe(true);
  });

  it('marks a Short YouTube rejected as failed, with the reason', async () => {
    const { deps, db } = await world(youtube({ videos: 'video-rejected' }).http);
    await postingTick(deps);
    await postingTick(deps);
    expect(listPosts(db)[0]).toMatchObject({
      state: 'failed',
      error: expect.stringContaining('duplicate'),
    });
  });

  it('does look past the planned days for a free slot when a missed post finds none', async () => {
    const offline = youtube({ token: () => reply('offline', 503) }).http;
    const { deps, db } = await world(offline);
    await postingTick(deps);
    for (const [nn, slotAt] of [
      ['04', '2026-10-04T12:00:00.000Z'],
      ['05', '2026-10-04T19:00:00.000Z'],
    ] as const) {
      const post = insertPost(db, { jobId: 'j1', nn, niche: 'streamers', slotAt, title: nn });
      updatePost(db, post.id, { state: 'published' });
    }
    await postingTick({ ...deps, now: () => new Date('2026-10-03T12:30:00Z') });
    expect(listPosts(db).find((p) => p.nn === '01')?.slotAt).toBe('2026-10-05T12:00:00.000Z');
  });

  it('moves a post whose slot passed before it was uploaded to the next free slot', async () => {
    const offline = youtube({ token: () => reply('offline', 503) }).http;
    const { deps, db } = await world(offline);
    await postingTick(deps);
    const later = { ...deps, now: () => new Date('2026-10-03T12:30:00Z') };
    await postingTick(later);
    expect(states(db).map(([nn, slot]) => [nn, slot])).toEqual([
      ['02', '2026-10-03T19:00:00.000Z'],
      ['01', '2026-10-04T12:00:00.000Z'],
    ]);
  });
});

describe('Shorts waiting for a slot', () => {
  // One slot a day, and today's has passed: the plan's two days hold one Short, so 02 waits.
  const crowded = async () => {
    const { deps, db } = await world(youtube({}).http, new Date('2026-10-03T13:00:00Z'));
    const posting = { slots: ['12:00'], paused: false, uploadEarly: false };
    writeSettings(db, { ...DEFAULT_SETTINGS, posting });
    await postingTick(deps);
    return { deps, db };
  };

  it('counts the cleared Shorts with no slot, per channel', async () => {
    const { deps } = await crowded();
    expect(await waitingCount(deps)).toEqual({ streamers: 1 });
  });

  it('gives waiting Shorts the next free slots past the planned days when asked', async () => {
    const { deps, db } = await crowded();
    expect(await scheduleWaiting(deps)).toBe(1);
    expect(states(db).map(([nn, slot]) => [nn, slot])).toEqual([
      ['01', '2026-10-04T12:00:00.000Z'],
      ['02', '2026-10-05T12:00:00.000Z'],
    ]);
    expect(await waitingCount(deps)).toEqual({});
  });

  it('gives one waiting Short its channel’s next free slot when asked', async () => {
    const { deps, db } = await crowded();
    expect(await scheduleShort(deps, 'j1', '02')).toBe('2026-10-05T12:00:00.000Z');
    expect(states(db).map(([nn]) => nn)).toEqual(['01', '02']);
  });

  it('schedules a cancelled Short again, in the next free slot', async () => {
    const { deps, db } = await crowded();
    updatePost(db, listPosts(db)[0]?.id ?? '', { state: 'cancelled' });
    expect(await scheduleShort(deps, 'j1', '01')).toBe('2026-10-04T12:00:00.000Z');
    expect(states(db)).toEqual([['01', '2026-10-04T12:00:00.000Z', 'scheduled']]);
  });

  it('keeps a cancelled Short cancelled when no slot is free', async () => {
    const { deps, db } = await crowded();
    updatePost(db, listPosts(db)[0]?.id ?? '', { state: 'cancelled' });
    writeSettings(db, {
      ...DEFAULT_SETTINGS,
      posting: { slots: [], paused: false, uploadEarly: false },
    });
    expect(await scheduleShort(deps, 'j1', '01')).toBeNull();
    expect(states(db).map(([, , state]) => state)).toEqual(['cancelled']);
  });
});
