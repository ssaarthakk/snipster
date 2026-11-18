import { addAlert, insertJob, insertPost, openDb, saveChannel, updatePost } from '@snipster/core';
import { type Post, SETUP_READY } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import type { ApiDeps, ApiRequest } from './api.ts';
import { handleRequest } from './api.ts';
import { youtubeCheck } from './api-channels.ts';

const deps = (): ApiDeps => ({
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
  connect: async (niche) => `https://accounts.google.com/x?niche=${niche}`,
  connectDrive: async () => 'https://accounts.google.com/x?drive',
  settingsSaved: () => {},
  learn: () => {},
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
});

const call = (d: ApiDeps, method: string, path: string, body?: unknown) => {
  const request: ApiRequest = {
    method,
    path,
    authorization: 'Bearer secret-token-123456',
    body: body === undefined ? '' : JSON.stringify(body),
  };
  return handleRequest(request, d);
};

describe('YouTube channels and credentials', () => {
  it('starts connecting a channel for a niche that has a style profile', async () => {
    const d = deps();
    const result = await call(d, 'POST', '/channels/connect', { niche: 'streamers' });
    expect(result).toEqual({
      status: 200,
      body: { authUrl: 'https://accounts.google.com/x?niche=streamers' },
    });
    expect((await call(d, 'POST', '/channels/connect', { niche: 'cooking' })).status).toBe(400);
  });

  it('lists channels without their logins, and disconnects one', async () => {
    const d = deps();
    saveChannel(d.db, {
      niche: 'vtubers',
      channelId: 'UCv',
      title: 'Oshi',
      refreshToken: 'secret',
    });
    const listed = await call(d, 'GET', '/channels');
    expect(JSON.stringify(listed.body)).not.toContain('secret');
    await call(d, 'DELETE', '/channels/vtubers');
    expect((await call(d, 'GET', '/channels')).body).toEqual({ channels: [] });
  });

  it('keeps the Google client file and the Twitch app, and only says which it has', async () => {
    const d = deps();
    expect((await call(d, 'GET', '/credentials')).body).toEqual({
      google: false,
      twitch: false,
      drive: false,
    });
    const file = {
      installed: {
        client_id: 'id.apps.googleusercontent.com',
        client_secret: 'gs',
        redirect_uris: ['http://localhost'],
      },
    };
    expect((await call(d, 'PUT', '/credentials/google', file)).status).toBe(204);
    expect(
      (await call(d, 'PUT', '/credentials/twitch', { clientId: 'tw', clientSecret: 'ts' })).status,
    ).toBe(204);
    expect((await call(d, 'GET', '/credentials')).body).toEqual({
      google: true,
      twitch: true,
      drive: false,
    });
    expect((await call(d, 'PUT', '/credentials/google', { web: {} })).status).toBe(400);
  });

  it('reports the YouTube channels in the startup checks', () => {
    const d = deps();
    expect(youtubeCheck(d.db)).toMatchObject({ ok: false, required: false });
    saveChannel(d.db, { niche: 'streamers', channelId: 'UCs', title: 'Peak', refreshToken: 'r' });
    expect(youtubeCheck(d.db)).toMatchObject({ ok: true, detail: 'streamers: Peak' });
  });
});

describe('posts and alerts', () => {
  it('lists posts and cancels one that is not uploaded yet', async () => {
    const d = deps();
    insertJob(d.db, { id: 'j1', url: 'u', sourceId: null });
    const post = insertPost(d.db, {
      jobId: 'j1',
      nn: '01',
      niche: 'streamers',
      slotAt: '2026-10-04T12:00:00.000Z',
      title: 'A',
    });
    expect(((await call(d, 'GET', '/posts')).body as { posts: unknown[] }).posts).toHaveLength(1);
    const cancelled = await call(d, 'POST', `/posts/${post.id}/cancel`);
    expect(cancelled.body).toMatchObject({ state: 'cancelled' });
    expect((await call(d, 'POST', `/posts/${post.id}/cancel`)).status).toBe(409);
    expect((await call(d, 'POST', '/posts/nope/cancel')).status).toBe(404);
  });

  const failedPost = (d: ApiDeps) => {
    insertJob(d.db, { id: 'j1', url: 'u', sourceId: null });
    return insertPost(d.db, {
      jobId: 'j1',
      nn: '01',
      niche: 'streamers',
      slotAt: '2026-10-04T12:00:00.000Z',
      title: 'A',
    });
  };

  it('does schedule a cancelled post again when rescheduled', async () => {
    const d = deps();
    const post = failedPost(d);
    await call(d, 'POST', `/posts/${post.id}/cancel`);
    const again = (await call(d, 'POST', `/posts/${post.id}/retry`)).body as Post;
    expect(again).toMatchObject({ state: 'scheduled', error: null });
  });

  it('retries only a failed or cancelled post', async () => {
    const d = deps();
    const post = failedPost(d);
    expect((await call(d, 'POST', `/posts/${post.id}/retry`)).status).toBe(409);
    expect((await call(d, 'POST', '/posts/nope/retry')).status).toBe(404);
  });

  it('uploads a Short YouTube rejected anew, under a new reference', async () => {
    const d = deps();
    const post = failedPost(d);
    updatePost(d.db, post.id, { state: 'failed', error: 'rejected', attempts: 1, videoId: 'v1' });
    const retried = (await call(d, 'POST', `/posts/${post.id}/retry`)).body as Post;
    expect(retried).toMatchObject({ state: 'scheduled', error: null, attempts: 0, videoId: null });
    // The old video can't be taken for the new upload's lost answer.
    expect(retried.ref).not.toBe(post.ref);
  });

  it('first looks for a lost upload of a Short whose uploads failed', async () => {
    const d = deps();
    const post = failedPost(d);
    updatePost(d.db, post.id, { state: 'failed', error: 'network', attempts: 3 });
    const retried = (await call(d, 'POST', `/posts/${post.id}/retry`)).body as Post;
    // One of those uploads may have reached YouTube: the poster searches by reference when
    // attempts > 0, before uploading again.
    expect(retried).toMatchObject({ state: 'scheduled', error: null, attempts: 1, ref: post.ref });
  });

  it('says how many Shorts wait for a slot, and schedules them', async () => {
    const d = {
      ...deps(),
      waiting: async () => ({ streamers: 2 }),
      scheduleWaiting: async () => 2,
    };
    expect((await call(d, 'GET', '/posts/waiting')).body).toEqual({ waiting: { streamers: 2 } });
    expect((await call(d, 'POST', '/posts/waiting/schedule')).body).toEqual({ scheduled: 2 });
  });

  it('schedules one Short in its next free slot, or says none is free', async () => {
    const slot = '2026-10-05T12:00:00.000Z';
    const d = {
      ...deps(),
      scheduleShort: async (_job: string, nn: string) => (nn === '01' ? slot : null),
    };
    expect((await call(d, 'POST', '/clips/j1/01/schedule')).body).toEqual({ slotAt: slot });
    expect((await call(d, 'POST', '/clips/j1/02/schedule')).body).toEqual({ slotAt: null });
  });

  it('lists alerts and dismisses one', async () => {
    const d = deps();
    const alert = addAlert(d.db, { kind: 'quota', message: 'Quota used up' }, new Date());
    expect(((await call(d, 'GET', '/alerts')).body as { alerts: unknown[] }).alerts).toHaveLength(
      1,
    );
    expect((await call(d, 'POST', `/alerts/${alert?.id}/dismiss`)).status).toBe(204);
    expect((await call(d, 'GET', '/alerts')).body).toEqual({ alerts: [] });
  });
});
