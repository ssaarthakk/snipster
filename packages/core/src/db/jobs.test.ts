import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getJob,
  insertJob,
  jobExists,
  jobForUrl,
  listJobs,
  nextPendingJob,
  requeueStoppedJobs,
  retryNow,
  setJobFreed,
  setJobStatus,
  setStepState,
} from './jobs.ts';
import { openDb } from './open.ts';
import { saveSource } from './sources.ts';

const dirs: string[] = [];
function tempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'snipster-db-'));
  dirs.push(dir);
  return join(dir, 'test.db');
}
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('openDb', () => {
  it('creates the schema and can be reopened without re-running migrations', () => {
    const path = tempDbPath();
    const first = openDb(path);
    insertJob(first, { id: 'j1', url: 'https://example.com/v', sourceId: null });
    first.close();

    const second = openDb(path);
    expect(listJobs(second).map((job) => job.id)).toEqual(['j1']);
    second.close();
  });
});

describe('job queries', () => {
  it('inserts a pending job with no step states', () => {
    const db = openDb(':memory:');
    const job = insertJob(db, { id: 'j1', url: 'file.mp4', sourceId: null });
    expect(job).toMatchObject({ id: 'j1', url: 'file.mp4', status: 'pending', stepStates: {} });
  });

  it('persists per-step states', () => {
    const db = openDb(':memory:');
    insertJob(db, { id: 'j1', url: 'file.mp4', sourceId: null });
    setStepState(db, 'j1', 'fetch', { status: 'done', updatedAt: '2026-09-26T00:00:00Z' });
    setStepState(db, 'j1', 'audio', { status: 'failed', error: 'boom', updatedAt: 'x' });

    const job = getJob(db, 'j1');
    expect(job.stepStates).toEqual({
      fetch: { status: 'done', updatedAt: '2026-09-26T00:00:00Z' },
      audio: { status: 'failed', error: 'boom', updatedAt: 'x' },
    });
  });

  it('throws when a job does not exist', () => {
    expect(() => getJob(openDb(':memory:'), 'missing')).toThrow('Job not found: missing');
  });
});

describe('the job queue', () => {
  const source = { name: 'CaseOh', channelUrl: 'https://twitch.tv/caseoh_', niche: 'streamers' };

  it('keeps the source a job was created for', () => {
    const db = openDb(':memory:');
    const { id } = saveSource(db, { ...source, allowed: true, post: true, cam: null });
    expect(insertJob(db, { id: 'j1', url: 'v', sourceId: id }).sourceId).toBe(id);
  });

  it('gives the oldest pending job next, and none when the queue is empty', () => {
    const db = openDb(':memory:');
    expect(nextPendingJob(db)).toBeNull();
    insertJob(db, { id: 'old', url: 'a', sourceId: null });
    insertJob(db, { id: 'new', url: 'b', sourceId: null });
    setJobStatus(db, 'old', 'done');
    insertJob(db, { id: 'newer', url: 'c', sourceId: null });
    expect(nextPendingJob(db)?.id).toBe('new');
  });

  it('runs a job you started before one found automatically, which waits for the nightly window', () => {
    const db = openDb(':memory:');
    insertJob(db, { id: 'found', url: 'a', sourceId: null, origin: 'auto' });
    expect(nextPendingJob(db, { allowAuto: false })).toBeNull();
    expect(nextPendingJob(db, { allowAuto: true })?.id).toBe('found');
    insertJob(db, { id: 'mine', url: 'b', sourceId: null });
    expect(nextPendingJob(db, { allowAuto: true })?.id).toBe('mine');
    expect(jobForUrl(db, 'a')?.id).toBe('found');
    expect(jobForUrl(db, 'z')).toBeNull();
  });

  it('does run a live cut before an older job you started, even outside the nightly window', () => {
    const db = openDb(':memory:');
    insertJob(db, { id: 'mine', url: 'a', sourceId: null });
    insertJob(db, { id: 'cut', url: 'b', sourceId: null, origin: 'live' });
    expect(nextPendingJob(db, { allowAuto: false })?.id).toBe('cut');
  });

  it('does keep a retried live cut live, with its old step states cleared', () => {
    const db = openDb(':memory:');
    insertJob(db, { id: 'cut', url: 'a', sourceId: null, origin: 'live' });
    insertJob(db, { id: 'found', url: 'b', sourceId: null, origin: 'auto' });
    setStepState(db, 'cut', 'fetch', { status: 'failed', error: 'no audio', updatedAt: 'now' });
    setJobStatus(db, 'cut', 'failed');
    retryNow(db, 'cut');
    retryNow(db, 'found');
    expect(getJob(db, 'cut')).toMatchObject({ status: 'pending', origin: 'live', stepStates: {} });
    expect(getJob(db, 'found').origin).toBe('manual');
  });

  it('puts jobs that were running or waiting for quota back in the queue after a restart', () => {
    const db = openDb(':memory:');
    for (const [id, status] of [
      ['j1', 'running'],
      ['j2', 'waiting_for_quota'],
      ['j3', 'failed'],
    ] as const) {
      insertJob(db, { id, url: id, sourceId: null });
      setJobStatus(db, id, status);
    }
    requeueStoppedJobs(db);
    expect(['j1', 'j2', 'j3'].map((id) => getJob(db, id).status)).toEqual([
      'pending',
      'pending',
      'failed',
    ]);
  });

  it('knows whether a job exists', () => {
    const db = openDb(':memory:');
    insertJob(db, { id: 'j1', url: 'a', sourceId: null });
    expect([jobExists(db, 'j1'), jobExists(db, 'nope')]).toEqual([true, false]);
  });
});

describe('freed jobs', () => {
  it('records when a job freed its source files', () => {
    const db = openDb(':memory:');
    expect(insertJob(db, { id: 'j1', url: 'a', sourceId: null }).freedAt).toBeNull();
    setJobFreed(db, 'j1');
    expect(getJob(db, 'j1').freedAt).toEqual(expect.any(String));
  });
});
