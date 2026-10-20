import { insertJob, nextPendingJob, setJobFreed, setJobStatus } from '@snipster/core';
import { DEFAULT_SETTINGS } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { handleRequest } from './api.ts';
import { addSource, call, caseoh, checks, deps, finishedJob, request } from './api-test-kit.ts';

describe('the daemon API', () => {
  it('rejects every route without the right token', async () => {
    for (const path of ['/status', '/sources', '/jobs', '/clips', '/settings', '/niches']) {
      const result = await handleRequest(request({ path, authorization: 'Bearer nope' }), deps());
      expect([path, result.status]).toEqual([path, 401]);
    }
  });

  it('returns the startup checks and the niches with a style profile', async () => {
    const d = deps();
    expect(await call(d, 'GET', '/status')).toEqual({ status: 200, body: { checks } });
    expect((await call(d, 'GET', '/niches')).body).toEqual({ niches: ['streamers', 'vtubers'] });
  });

  it('answers 404 for a path with a broken escape instead of crashing', async () => {
    expect((await call(deps(), 'PUT', '/sources/%E0', caseoh)).status).toBe(404);
  });

  it('answers unknown routes with 404 and a body that is not JSON with 400', async () => {
    const d = deps();
    expect((await call(d, 'GET', '/nope')).status).toBe(404);
    const garbage = await handleRequest(request({ method: 'POST', path: '/jobs', body: 'x' }), d);
    expect(garbage).toEqual({ status: 400, body: { error: 'body is not valid JSON' } });
  });
});

describe('sources', () => {
  it('adds, lists, updates and deletes a source', async () => {
    const d = deps();
    const { id } = await addSource(d);
    expect((await call(d, 'GET', '/sources')).body).toEqual({ sources: [{ ...caseoh, id }] });
    const updated = await call(d, 'PUT', `/sources/${id}`, { ...caseoh, allowed: false });
    expect(updated).toEqual({ status: 200, body: { ...caseoh, id, allowed: false } });
    expect((await call(d, 'DELETE', `/sources/${id}`)).status).toBe(204);
    expect((await call(d, 'GET', '/sources')).body).toEqual({ sources: [] });
  });

  it('rejects an invalid source and updating one that does not exist', async () => {
    const d = deps();
    expect((await call(d, 'POST', '/sources', { ...caseoh, channelUrl: 'nope' })).status).toBe(400);
    expect((await call(d, 'PUT', '/sources/missing', caseoh)).status).toBe(404);
  });

  it('grabs a frame of a video for drawing the cam box', async () => {
    const d = deps();
    const result = await call(d, 'POST', '/sources/frame', { url: 'https://v/1', atS: 600 });
    const frame = Buffer.from('frame of https://v/1 at 600').toString('base64');
    expect(result).toEqual({ status: 200, body: { image: `data:image/jpeg;base64,${frame}` } });
  });
});

describe('jobs', () => {
  it('queues a job for an allowed source and wakes the runner', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const created = await call(d, 'POST', '/jobs', { url: ' https://youtu.be/x ', sourceId: id });
    expect(created).toMatchObject({
      status: 201,
      body: { url: 'https://youtu.be/x', sourceId: id, status: 'pending' },
    });
    expect(d.woken).toEqual(['wake']);
    expect((await call(d, 'GET', '/jobs')).body).toMatchObject({ jobs: [{ sourceId: id }] });
  });

  it('refuses a job for a source that is not allowed or does not exist', async () => {
    const d = deps();
    const { id } = await addSource(d, { allowed: false });
    const refused = await call(d, 'POST', '/jobs', { url: 'https://youtu.be/x', sourceId: id });
    expect(refused).toEqual({ status: 400, body: { error: 'the source is not allowed' } });
    const unknown = await call(d, 'POST', '/jobs', { url: 'https://youtu.be/x', sourceId: 'no' });
    expect(unknown).toEqual({ status: 400, body: { error: 'unknown source' } });
    expect(d.woken).toEqual([]);
  });
});

describe('first-run setup', () => {
  it('says how setup is going, and retries it when asked', async () => {
    const d = deps();
    d.setupControl.state = { status: 'failed', step: 'worker', detail: 'no space left' };
    expect((await call(d, 'GET', '/setup')).body).toEqual(d.setupControl.state);
    expect((await call(d, 'POST', '/setup/retry')).status).toBe(204);
    expect(d.setupControl.retries).toBe(1);
  });
});

describe('settings', () => {
  it('returns the defaults, then the saved settings', async () => {
    const d = deps();
    expect((await call(d, 'GET', '/settings')).body).toEqual(DEFAULT_SETTINGS);
    const changed = { ...DEFAULT_SETTINGS, postsPerVideo: 2, startAtLogin: true };
    expect(await call(d, 'PUT', '/settings', changed)).toEqual({ status: 200, body: changed });
    expect((await call(d, 'GET', '/settings')).body).toEqual(changed);
    // The daemon then adds (or removes) its Windows login entry.
    expect(d.saved).toEqual([true]);
  });

  it('rejects settings outside the allowed ranges', async () => {
    const d = deps();
    const bad = await call(d, 'PUT', '/settings', { ...DEFAULT_SETTINGS, shortsPerVideo: 99 });
    expect(bad.status).toBe(400);
  });
});

describe('retrying a job', () => {
  it('queues a failed job again and wakes the runner', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    setJobStatus(d.db, job.id, 'failed');
    const retried = await call(d, 'POST', `/jobs/${job.id}/retry`);
    expect(retried.body).toMatchObject({ id: job.id, status: 'pending' });
    expect(d.woken).toEqual(['wake', 'wake']);
  });

  it('runs a retried found stream at once, not only in the nightly window', async () => {
    const d = deps();
    const { id } = await addSource(d);
    insertJob(d.db, { id: 'found', url: 'https://youtu.be/f1', sourceId: id, origin: 'auto' });
    setJobStatus(d.db, 'found', 'failed');
    await call(d, 'POST', '/jobs/found/retry');
    expect(nextPendingJob(d.db, { allowAuto: false })?.id).toBe('found');
  });

  it('queues a finished job again when it made no Shorts, and clears its freed files', async () => {
    const d = deps();
    const { id } = await addSource(d);
    insertJob(d.db, { id: 'empty', url: 'https://youtu.be/v1', sourceId: id });
    setJobStatus(d.db, 'empty', 'done');
    setJobFreed(d.db, 'empty');
    const retried = await call(d, 'POST', '/jobs/empty/retry');
    expect(retried.body).toMatchObject({ status: 'pending', freedAt: null });
  });

  it('refuses a job that has not ended, made Shorts, or does not exist', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    expect((await call(d, 'POST', `/jobs/${job.id}/retry`)).status).toBe(409);
    await finishedJob(d, 'https://youtu.be/v1');
    setJobStatus(d.db, job.id, 'done');
    expect((await call(d, 'POST', `/jobs/${job.id}/retry`)).status).toBe(409);
    expect((await call(d, 'POST', '/jobs/nope/retry')).status).toBe(404);
  });
});

describe('starting a job now', () => {
  it('asks the runner to start a queued job, and refuses any other', async () => {
    const d = deps();
    const { id } = await addSource(d);
    insertJob(d.db, { id: 'j1', url: 'https://youtu.be/v1', sourceId: id });
    insertJob(d.db, { id: 'j2', url: 'https://youtu.be/v2', sourceId: id });
    setJobStatus(d.db, 'j2', 'running');
    expect((await call(d, 'POST', '/jobs/j1/start')).status).toBe(200);
    expect((await call(d, 'POST', '/jobs/j2/start')).status).toBe(409);
    expect((await call(d, 'POST', '/jobs/nope/start')).status).toBe(404);
    expect(d.started).toEqual(['j1']);
    expect(d.woken).toEqual(['wake']);
  });
});

describe('cancelling a job', () => {
  it('asks the runner to cancel a queued or running job', async () => {
    const d = deps();
    const { id } = await addSource(d);
    insertJob(d.db, { id: 'j1', url: 'https://youtu.be/v1', sourceId: id });
    setJobStatus(d.db, 'j1', 'running');
    expect((await call(d, 'POST', '/jobs/j1/cancel')).status).toBe(204);
    expect(d.cancelled).toEqual(['j1']);
  });

  it('refuses a job that has already ended, or does not exist', async () => {
    const d = deps();
    const { id } = await addSource(d);
    insertJob(d.db, { id: 'j1', url: 'https://youtu.be/v1', sourceId: id });
    setJobStatus(d.db, 'j1', 'done');
    expect((await call(d, 'POST', '/jobs/j1/cancel')).status).toBe(409);
    expect((await call(d, 'POST', '/jobs/nope/cancel')).status).toBe(404);
    expect(d.cancelled).toEqual([]);
  });
});
