import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getJob, insertJob, nextPendingJob, openDb, setJobStatus } from '@snipster/core';
import { type CheckResult, DEFAULT_SETTINGS } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type ApiDeps, type ApiRequest, handleRequest } from './api.ts';

const checks: CheckResult[] = [{ name: 'ffmpeg', ok: true, required: true, detail: '8.1.2' }];

let jobsRoot = '';
beforeEach(async () => {
  jobsRoot = await mkdtemp(join(tmpdir(), 'snipster-api-'));
});
afterEach(async () => {
  await rm(jobsRoot, { recursive: true, force: true });
});

const deps = () => {
  const woken: string[] = [];
  const saved: boolean[] = [];
  const d: ApiDeps = {
    db: openDb(':memory:'),
    token: 'secret-token-123456',
    checks: async () => checks,
    niches: () => ['streamers', 'vtubers'],
    jobFolder: (url) => `folder-${url.split('/').at(-1)}`,
    jobsDir: () => jobsRoot,
    grabFrame: async (url, atS) => Buffer.from(`frame of ${url} at ${atS}`),
    wake: () => woken.push('wake'),
    connect: async (niche) => `https://accounts.google.com/x?niche=${niche}`,
    settingsSaved: (settings) => saved.push(settings.startAtLogin),
    learn: () => {},
  };
  return Object.assign(d, { woken, saved });
};

const request = (overrides: Partial<ApiRequest> = {}): ApiRequest => ({
  method: 'GET',
  path: '/status',
  authorization: 'Bearer secret-token-123456',
  body: '',
  ...overrides,
});
const call = (d: ApiDeps, method: string, path: string, body?: unknown) =>
  handleRequest(request({ method, path, body: body === undefined ? '' : JSON.stringify(body) }), d);

const caseoh = {
  name: 'CaseOh',
  channelUrl: 'https://www.twitch.tv/caseoh_',
  niche: 'streamers',
  allowed: true,
  cam: { x: 0, y: 0.14, w: 0.2, h: 0.25 },
};
const addSource = async (d: ApiDeps, overrides = {}) =>
  (await call(d, 'POST', '/sources', { ...caseoh, ...overrides })).body as { id: string };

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

// A finished job folder with two Shorts: 01 posted by the gate, 02 held for its ending.
async function finishedJob(d: ApiDeps, url: string) {
  const shorts = join(jobsRoot, d.jobFolder(url), 'shorts');
  await mkdir(shorts, { recursive: true });
  const judge = (failures: object[]) => ({
    failures,
    summary: 's',
    verdict: failures.length ? 'hold' : 'post',
  });
  const entry = (nn: string, failures: object[]) => ({
    nn,
    candidateId: `c${nn}`,
    error: null,
    durationS: 21.5,
    title: `Short ${nn}`,
    judge: judge(failures),
  });
  await writeFile(
    join(shorts, 'judged.json'),
    JSON.stringify({
      shorts: [
        entry('01', []),
        entry('02', [{ kind: 'ending', detail: 'cut off' }]),
        { nn: '03', candidateId: 'c03', error: 'dropped in review: broken' },
      ],
    }),
  );
}

describe('clips', () => {
  it("lists every job's finished Shorts with the gate's verdict and your decision", async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    await finishedJob(d, 'https://youtu.be/v1');
    expect((await call(d, 'POST', `/clips/${job.id}/01`, { decision: 'approved' })).status).toBe(
      204,
    );
    const { clips } = (await call(d, 'GET', '/clips')).body as { clips: unknown[] };
    expect(clips).toEqual([
      expect.objectContaining({
        jobId: job.id,
        folder: 'folder-v1',
        nn: '01',
        title: 'Short 01',
        sourceName: 'CaseOh',
        verdict: 'post',
        failures: [],
        decision: 'approved',
      }),
      expect.objectContaining({
        nn: '02',
        verdict: 'hold',
        failures: [{ kind: 'ending', detail: 'cut off' }],
        decision: null,
      }),
    ]);
  });

  it('answers 404 for a decision on a job that does not exist', async () => {
    const d = deps();
    const result = await call(d, 'POST', '/clips/nope/01', { decision: 'approved' });
    expect(result).toEqual({ status: 404, body: { error: 'unknown job' } });
  });

  it('rejects a decision that is not approve, reject or clear', async () => {
    const d = deps();
    const bad = await call(d, 'POST', '/clips/j1/01', { decision: 'maybe' });
    expect(bad.status).toBe(400);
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

describe('freeing source files', () => {
  // A finished job (see finishedJob: Shorts 01 and 02) with its source video still on disk.
  async function doneJob(d: ReturnType<typeof deps>) {
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    await finishedJob(d, 'https://youtu.be/v1');
    const source = join(jobsRoot, 'folder-v1', 'source.mp4');
    await writeFile(source, 'video');
    return { jobId: job.id, source };
  }

  it("frees a job's source once you decided all its Shorts", async () => {
    const d = deps();
    const { jobId, source } = await doneJob(d);
    setJobStatus(d.db, jobId, 'done');
    await call(d, 'POST', `/clips/${jobId}/01`, { decision: 'approved' });
    expect(existsSync(source)).toBe(true);
    await call(d, 'POST', `/clips/${jobId}/02`, { decision: 'rejected' });
    expect(existsSync(source)).toBe(false);
    expect(getJob(d.db, jobId).freedAt).toEqual(expect.any(String));
  });

  it('frees a finished job when you ask', async () => {
    const d = deps();
    const { jobId, source } = await doneJob(d);
    setJobStatus(d.db, jobId, 'done');
    expect(await call(d, 'POST', `/jobs/${jobId}/free`)).toEqual({
      status: 200,
      body: { freedBytes: 5 },
    });
    expect(existsSync(source)).toBe(false);
  });

  it('refuses to free a job that is still running, or one that does not exist', async () => {
    const d = deps();
    const { jobId, source } = await doneJob(d);
    setJobStatus(d.db, jobId, 'running');
    expect((await call(d, 'POST', `/jobs/${jobId}/free`)).status).toBe(409);
    expect(existsSync(source)).toBe(true);
    expect((await call(d, 'POST', '/jobs/nope/free')).status).toBe(404);
  });
});

describe('a job’s log', () => {
  it('returns the last lines of its log and the source duration', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    const folder = join(jobsRoot, 'folder-v1');
    await mkdir(join(folder, 'logs'), { recursive: true });
    const lines = Array.from({ length: 250 }, (_, i) => `line ${i}`);
    await writeFile(join(folder, 'logs', 'job.log'), `${lines.join('\n')}\n`);
    await writeFile(
      join(folder, 'probe.json'),
      JSON.stringify({ durationS: 10763.5, width: 1920, height: 1080, fps: 60, reencoded: false }),
    );
    const result = await call(d, 'GET', `/jobs/${job.id}/log`);
    expect(result.body).toEqual({ lines: lines.slice(-200), durationS: 10763.5 });
  });

  it('knows the length from the audio, before any video is downloaded (Phase 9)', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v3', sourceId: id }))
      .body as { id: string };
    const folder = join(jobsRoot, 'folder-v3');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'media.json'), JSON.stringify({ durationS: 19583.3 }));
    const result = await call(d, 'GET', `/jobs/${job.id}/log`);
    expect(result.body).toMatchObject({ durationS: 19583.3 });
  });

  it('is empty before the job wrote anything, and 404 for an unknown job', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v2', sourceId: id }))
      .body as { id: string };
    expect((await call(d, 'GET', `/jobs/${job.id}/log`)).body).toEqual({
      lines: [],
      durationS: null,
    });
    expect((await call(d, 'GET', '/jobs/nope/log')).status).toBe(404);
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

  it('refuses a job that has not failed, or does not exist', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    expect((await call(d, 'POST', `/jobs/${job.id}/retry`)).status).toBe(409);
    expect((await call(d, 'POST', '/jobs/nope/retry')).status).toBe(404);
  });
});
