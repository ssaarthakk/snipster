import type { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { deleteJob, insertJob, setJobStatus } from './jobs.ts';
import { addLiveMoment, liveCutsSince, liveMomentOf, setLiveCut } from './live-moments.ts';
import { openDb } from './open.ts';

const DAY_START = 1_000_000;

// A moment of `sourceId` at `at`, cut into a job with that id.
function cut(db: DatabaseSync, sourceId: string, at: number, jobId: string) {
  const id = addLiveMoment(db, { sourceId, at, ratio: 4 });
  insertJob(db, { id: jobId, url: `${jobId}.mp4`, sourceId: null, origin: 'live' });
  setLiveCut(db, id, jobId, at - 90_000);
}

describe('liveCutsSince', () => {
  it('does count each channel’s cuts on its own', () => {
    const db = openDb(':memory:');
    cut(db, 'speed', DAY_START + 1, 'a');
    cut(db, 'speed', DAY_START + 2, 'b');
    cut(db, 'kai', DAY_START + 3, 'c');
    expect(liveCutsSince(db, 'speed', DAY_START)).toBe(2);
    expect(liveCutsSince(db, 'kai', DAY_START)).toBe(1);
  });

  it('does not count a cut whose job failed or was deleted, or a moment never cut', () => {
    const db = openDb(':memory:');
    cut(db, 'speed', DAY_START + 1, 'failed');
    cut(db, 'speed', DAY_START + 2, 'deleted');
    cut(db, 'speed', DAY_START + 3, 'done');
    addLiveMoment(db, { sourceId: 'speed', at: DAY_START + 4, ratio: 9 });
    setJobStatus(db, 'failed', 'failed');
    setJobStatus(db, 'done', 'done');
    deleteJob(db, 'deleted');
    expect(liveCutsSince(db, 'speed', DAY_START)).toBe(1);
  });

  it('does not count yesterday’s cuts', () => {
    const db = openDb(':memory:');
    cut(db, 'speed', DAY_START - 1, 'old');
    expect(liveCutsSince(db, 'speed', DAY_START)).toBe(0);
  });
});

describe('liveMomentOf', () => {
  it('does give the moment a job was cut for, and null for any other job', () => {
    const db = openDb(':memory:');
    cut(db, 'speed', DAY_START, 'cut');
    expect(liveMomentOf(db, 'cut')).toEqual({
      sourceId: 'speed',
      at: DAY_START,
      ratio: 4,
      cutStart: DAY_START - 90_000,
    });
    expect(liveMomentOf(db, 'vod')).toBeNull();
  });
});
