import type { DatabaseSync } from 'node:sqlite';
import { type Job, JobSchema, type StepState } from '@snipster/shared';

type Row = Record<string, unknown>;

// Rows are validated like any other external data: a bad row fails loudly, not deep in a step.
const toJob = (row: Row): Job =>
  JobSchema.parse({
    id: row.id,
    url: row.url,
    status: row.status,
    createdAt: row.created_at,
    stepStates: JSON.parse(String(row.step_states)),
  });

export function insertJob(db: DatabaseSync, job: Pick<Job, 'id' | 'url'>): Job {
  db.prepare('INSERT INTO jobs (id, url, status, created_at) VALUES (?, ?, ?, ?)').run(
    job.id,
    job.url,
    'pending',
    new Date().toISOString(),
  );
  return getJob(db, job.id);
}

export function getJob(db: DatabaseSync, id: string): Job {
  const row = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
  if (!row) {
    throw new Error(`Job not found: ${id}`);
  }
  return toJob(row);
}

export function listJobs(db: DatabaseSync): Job[] {
  return db.prepare('SELECT * FROM jobs ORDER BY created_at DESC, id DESC').all().map(toJob);
}

export function setStepState(db: DatabaseSync, id: string, step: string, state: StepState): void {
  db.prepare(
    `UPDATE jobs SET step_states = json_set(step_states, '$.' || ?, json(?)) WHERE id = ?`,
  ).run(step, JSON.stringify(state), id);
}
