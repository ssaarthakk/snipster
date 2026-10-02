import { describe, expect, it } from 'vitest';
import { listDecisions, setDecision } from './decisions.ts';
import { insertJob } from './jobs.ts';
import { openDb } from './open.ts';

const withJob = () => {
  const db = openDb(':memory:');
  insertJob(db, { id: 'j1', url: 'v', sourceId: null });
  return db;
};

describe('clip decisions', () => {
  it('stores your decision on a Short', () => {
    const db = withJob();
    setDecision(db, { jobId: 'j1', nn: '02', decision: 'approved' });
    expect(listDecisions(db).get('j1/02')).toBe('approved');
  });

  it('replaces an earlier decision on the same Short', () => {
    const db = withJob();
    setDecision(db, { jobId: 'j1', nn: '02', decision: 'approved' });
    setDecision(db, { jobId: 'j1', nn: '02', decision: 'rejected' });
    expect([...listDecisions(db)]).toEqual([['j1/02', 'rejected']]);
  });

  it('clears a decision', () => {
    const db = withJob();
    setDecision(db, { jobId: 'j1', nn: '02', decision: 'approved' });
    setDecision(db, { jobId: 'j1', nn: '02', decision: null });
    expect(listDecisions(db).size).toBe(0);
  });

  it('refuses a decision for a job that does not exist', () => {
    const db = withJob();
    expect(() => setDecision(db, { jobId: 'nope', nn: '01', decision: 'approved' })).toThrow();
  });
});
