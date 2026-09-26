import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { getJob, insertJob, listJobs, setStepState } from './jobs.ts';
import { openDb } from './open.ts';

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
    insertJob(first, { id: 'j1', url: 'https://example.com/v' });
    first.close();

    const second = openDb(path);
    expect(listJobs(second).map((job) => job.id)).toEqual(['j1']);
    second.close();
  });
});

describe('job queries', () => {
  it('inserts a pending job with no step states', () => {
    const db = openDb(':memory:');
    const job = insertJob(db, { id: 'j1', url: 'file.mp4' });
    expect(job).toMatchObject({ id: 'j1', url: 'file.mp4', status: 'pending', stepStates: {} });
  });

  it('persists per-step states', () => {
    const db = openDb(':memory:');
    insertJob(db, { id: 'j1', url: 'file.mp4' });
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
