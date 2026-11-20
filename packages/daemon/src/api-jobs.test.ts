import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  getJob,
  insertPost,
  listPosts,
  saveDriveLink,
  setJobStatus,
  updatePost,
} from '@snipster/core';
import { describe, expect, it } from 'vitest';
import { addSource, call, caseoh, deps, finishedJob, jobsRoot } from './api-test-kit.ts';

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
        gate: 'cleared',
        failures: [],
        decision: 'approved',
      }),
      expect.objectContaining({
        nn: '02',
        gate: 'held',
        failures: [{ kind: 'ending', detail: 'cut off' }],
        decision: null,
      }),
    ]);
  });

  it('gives each Short its channel, where the moment starts and the stream’s title', async () => {
    const d = deps();
    const { id } = await addSource(d);
    await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id });
    await finishedJob(d, 'https://youtu.be/v1');
    const folder = join(jobsRoot(), 'folder-v1');
    const metadata = {
      title: 'GTA RP then reacts',
      description: '',
      channel: null,
      uploadDate: null,
    };
    await writeFile(join(folder, 'metadata.json'), JSON.stringify(metadata));
    const candidate = (cid: string, start: number) => ({
      id: cid,
      spans: [{ start, end: start + 20 }],
      durationS: 20,
      score: 0.5,
    });
    await writeFile(
      join(folder, 'merged.json'),
      JSON.stringify({ candidates: [candidate('c01', 13330), candidate('c02', 60)] }),
    );
    const { clips } = (await call(d, 'GET', '/clips')).body as { clips: unknown[] };
    expect(clips).toEqual([
      expect.objectContaining({
        nn: '01',
        niche: 'streamers',
        momentAtS: 13330,
        streamTitle: 'GTA RP then reacts',
      }),
      expect.objectContaining({ nn: '02', momentAtS: 60 }),
    ]);
  });

  it('gives a Short its Drive link once it is uploaded there', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    await finishedJob(d, 'https://youtu.be/v1');
    const link = 'https://drive.google.com/file/d/f1/view';
    saveDriveLink(d.db, { jobId: job.id, nn: '01', fileId: 'f1', link }, new Date());
    const { clips } = (await call(d, 'GET', '/clips')).body as { clips: unknown[] };
    expect(clips).toEqual([
      expect.objectContaining({ nn: '01', driveLink: link }),
      expect.objectContaining({ nn: '02', driveLink: null }),
    ]);
  });

  it('marks a Short postable unless its source has posting off', async () => {
    const d = deps();
    const on = await addSource(d);
    const off = { ...caseoh, name: 'Off', channelUrl: 'https://www.twitch.tv/off' };
    const offId = (await addSource(d, off)).id;
    await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: on.id });
    await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v2', sourceId: offId });
    // Turned off after its Shorts were made: they still post. Posting off: Drive only.
    await call(d, 'PUT', `/sources/${offId}`, { ...off, allowed: false });
    await call(d, 'PUT', `/sources/${on.id}`, { ...caseoh, post: false });
    await finishedJob(d, 'https://youtu.be/v1');
    await finishedJob(d, 'https://youtu.be/v2');
    const { clips } = (await call(d, 'GET', '/clips')).body as {
      clips: { sourceName: string; postable: boolean }[];
    };
    const postable = new Set(clips.map((c) => `${c.sourceName} ${c.postable}`));
    expect(postable).toEqual(new Set(['CaseOh false', 'Off true']));
  });

  it('leaves them out while the files are missing', async () => {
    const d = deps();
    const { id } = await addSource(d);
    await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id });
    await finishedJob(d, 'https://youtu.be/v1');
    const { clips } = (await call(d, 'GET', '/clips')).body as { clips: unknown[] };
    expect(clips[0]).toMatchObject({ niche: 'streamers', momentAtS: null, streamTitle: null });
  });

  it('still lists a job’s Shorts when its moment or metadata file is half written', async () => {
    const d = deps();
    const { id } = await addSource(d);
    await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id });
    await finishedJob(d, 'https://youtu.be/v1');
    await writeFile(join(jobsRoot(), 'folder-v1', 'merged.json'), '{"candidates": [');
    await writeFile(join(jobsRoot(), 'folder-v1', 'metadata.json'), '{"title": 3}');
    const result = await call(d, 'GET', '/clips');
    expect(result.status).toBe(200);
    expect((result.body as { clips: unknown[] }).clips[0]).toMatchObject({
      momentAtS: null,
      streamTitle: null,
    });
  });

  it('takes back a post not uploaded yet when its decision is cleared or rejected', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    await finishedJob(d, 'https://youtu.be/v1');
    const post = (nn: string) =>
      insertPost(d.db, {
        jobId: job.id,
        nn,
        niche: 'streamers',
        slotAt: '2026-10-05T12:00:00Z',
        title: nn,
      });
    post('01');
    updatePost(d.db, post('02').id, { state: 'uploaded', videoId: 'yt2' });
    await call(d, 'POST', `/clips/${job.id}/01`, { decision: null });
    await call(d, 'POST', `/clips/${job.id}/02`, { decision: 'rejected' });
    // 01 goes back to review; 02 is already on YouTube (private) and stays: delete it in Studio.
    expect(listPosts(d.db).map((p) => p.nn)).toEqual(['02']);
    const { clips } = (await call(d, 'GET', '/clips')).body as {
      clips: { nn: string; post: unknown }[];
    };
    expect(clips.find((c) => c.nn === '01')?.post).toBeNull();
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

describe('Fix & recheck', () => {
  it('heals a held Short in the background and refuses a cleared or decided one', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    await finishedJob(d, 'https://youtu.be/v1');
    setJobStatus(d.db, job.id, 'done');
    expect((await call(d, 'POST', `/clips/${job.id}/02/heal`)).status).toBe(202);
    expect(d.healed).toEqual([`${job.id}/02`]);
    expect((await call(d, 'POST', `/clips/${job.id}/01/heal`)).status).toBe(409);
    await call(d, 'POST', `/clips/${job.id}/02`, { decision: 'rejected' });
    expect((await call(d, 'POST', `/clips/${job.id}/02/heal`)).status).toBe(409);
    expect(d.healed).toHaveLength(1);
  });
});

describe('Review edits', () => {
  const intent = {
    skip: null,
    hook: null,
    segments: [{ from: 0, to: 9 }],
    hookOptions: ['Cop meets mime', 'He robbed 3 banks?'],
    hookText: 'He robbed 3 banks?',
    keepPauses: [],
    meta: { title: 'T', description: '', hashtags: [] },
    thumbnailWord: 0,
    why: '',
  };

  it('does render a Short again with one of its hook options, and no other text', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    await finishedJob(d, 'https://youtu.be/v1');
    setJobStatus(d.db, job.id, 'done');
    await writeFile(
      join(jobsRoot(), 'folder-v1', 'shorts', '02.intent.json'),
      JSON.stringify(intent),
    );
    const { clips } = (await call(d, 'GET', '/clips')).body as { clips: unknown[] };
    expect(clips[1]).toMatchObject({
      hookText: 'He robbed 3 banks?',
      hookOptions: intent.hookOptions,
    });
    const pick = (hookText: string) => call(d, 'POST', `/clips/${job.id}/02/hook`, { hookText });
    expect((await pick('Cop meets mime')).status).toBe(202);
    expect((await pick('Something else')).status).toBe(409);
    expect(d.healed).toEqual([`${job.id}/02: Cop meets mime [{"from":0,"to":9}]`]);
  });

  it('does refuse to trim a Short you already decided on', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    await finishedJob(d, 'https://youtu.be/v1');
    await writeFile(
      join(jobsRoot(), 'folder-v1', 'shorts', '02.intent.json'),
      JSON.stringify(intent),
    );
    await call(d, 'POST', `/clips/${job.id}/02`, { decision: 'approved' });
    const trim = await call(d, 'POST', `/clips/${job.id}/02/trim`, { edge: 'end', by: -1 });
    expect(trim).toMatchObject({
      status: 409,
      body: { error: 'you already decided on this Short' },
    });
    expect((await call(d, 'POST', `/clips/${job.id}/02/trim`, { edge: 'end', by: 2 })).status).toBe(
      400,
    );
    expect(d.healed).toEqual([]);
  });

  // A re-run job has its old intents beside a new transcript until design ends (Phase 17).
  it('does refuse an edit or a fix while the job runs', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    await finishedJob(d, 'https://youtu.be/v1');
    await writeFile(
      join(jobsRoot(), 'folder-v1', 'shorts', '02.intent.json'),
      JSON.stringify(intent),
    );
    setJobStatus(d.db, job.id, 'running');
    const refused = {
      status: 409,
      body: { error: 'the job is running again: wait until it is done' },
    };
    expect(
      await call(d, 'POST', `/clips/${job.id}/02/trim`, { edge: 'end', by: -1 }),
    ).toMatchObject(refused);
    expect(await call(d, 'POST', `/clips/${job.id}/02/heal`)).toMatchObject(refused);
    expect(d.healed).toEqual([]);
  });
});

describe('freeing source files', () => {
  // A finished job (see finishedJob: Shorts 01 and 02) with its source video still on disk.
  async function doneJob(d: ReturnType<typeof deps>) {
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
      .body as { id: string };
    await finishedJob(d, 'https://youtu.be/v1');
    const source = join(jobsRoot(), 'folder-v1', 'source.mp4');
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
    const folder = join(jobsRoot(), 'folder-v1');
    await mkdir(join(folder, 'logs'), { recursive: true });
    const lines = Array.from({ length: 250 }, (_, i) => `line ${i}`);
    await writeFile(join(folder, 'logs', 'job.log'), `${lines.join('\n')}\n`);
    await writeFile(
      join(folder, 'probe.json'),
      JSON.stringify({ durationS: 10763.5, width: 1920, height: 1080, fps: 60, reencoded: false }),
    );
    const result = await call(d, 'GET', `/jobs/${job.id}/log`);
    expect(result.body).toEqual({
      lines: lines.slice(-200),
      durationS: 10763.5,
      title: null,
      noShorts: null,
    });
  });

  it('returns the stream’s title once its metadata is fetched (the Queue’s card)', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v4', sourceId: id }))
      .body as { id: string };
    const folder = join(jobsRoot(), 'folder-v4');
    await mkdir(folder, { recursive: true });
    const metadata = { title: 'Mafiathon day 4', description: '', channel: null, uploadDate: null };
    await writeFile(join(folder, 'metadata.json'), JSON.stringify(metadata));
    const result = await call(d, 'GET', `/jobs/${job.id}/log`);
    expect(result.body).toMatchObject({ title: 'Mafiathon day 4' });
  });

  it('knows the length from the audio, before any video is downloaded (Phase 9)', async () => {
    const d = deps();
    const { id } = await addSource(d);
    const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v3', sourceId: id }))
      .body as { id: string };
    const folder = join(jobsRoot(), 'folder-v3');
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
      title: null,
      noShorts: null,
    });
    expect((await call(d, 'GET', '/jobs/nope/log')).status).toBe(404);
  });
});
