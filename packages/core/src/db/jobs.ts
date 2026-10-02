import type { DatabaseSync } from 'node:sqlite';
import { type Job, JobSchema, type Status, type StepState } from '@snipster/shared';

type Row = Record<string, unknown>;

// Rows are validated like any other external data: a bad row fails loudly, not deep in a step.
const toJob = (row: Row): Job =>
  JobSchema.parse({
    id: row.id,
    url: row.url,
    sourceId: row.source_id ?? null,
    freedAt: row.freed_at ?? null,
    status: row.status,
    createdAt: row.created_at,
    stepStates: JSON.parse(String(row.step_states)),
  });

export function insertJob(db: DatabaseSync, job: Pick<Job, 'id' | 'url' | 'sourceId'>): Job {
  db.prepare(
    'INSERT INTO jobs (id, url, source_id, status, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(job.id, job.url, job.sourceId, 'pending', new Date().toISOString());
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

export function setJobStatus(db: DatabaseSync, id: string, status: Status): void {
  db.prepare('UPDATE jobs SET status = ? WHERE id = ?').run(status, id);
}

// The queue: the oldest job still waiting to run.
export function nextPendingJob(db: DatabaseSync): Job | null {
  const row = db
    .prepare("SELECT * FROM jobs WHERE status = 'pending' ORDER BY created_at, rowid LIMIT 1")
    .get();
  return row ? toJob(row) : null;
}

// A daemon that stopped mid-job leaves it running (or waiting for a usage limit to reset); it goes
// back in the queue and resumes from its cached steps.
export function requeueStoppedJobs(db: DatabaseSync): void {
  db.prepare(
    "UPDATE jobs SET status = 'pending' WHERE status IN ('running', 'waiting_for_quota')",
  ).run();
}

export const jobExists = (db: DatabaseSync, id: string): boolean =>
  db.prepare('SELECT 1 FROM jobs WHERE id = ?').get(id) !== undefined;

export function setJobFreed(db: DatabaseSync, id: string): void {
  db.prepare('UPDATE jobs SET freed_at = ? WHERE id = ?').run(new Date().toISOString(), id);
}
