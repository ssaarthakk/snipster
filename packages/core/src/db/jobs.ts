import type { DatabaseSync } from 'node:sqlite';
import { type Job, JobSchema, type Origin, type Status, type StepState } from '@snipster/shared';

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
    origin: row.origin,
  });

// `auto`: found by discovery (Phase 7); it runs only in the nightly window. `live` (15d): a live
// cut, which runs before anything else.
type NewJob = Pick<Job, 'id' | 'url' | 'sourceId'> & { readonly origin?: Origin };

export function insertJob(db: DatabaseSync, job: NewJob): Job {
  db.prepare(
    'INSERT INTO jobs (id, url, source_id, status, created_at, origin) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(job.id, job.url, job.sourceId, 'pending', new Date().toISOString(), job.origin ?? 'manual');
  return getJob(db, job.id);
}

// Found streams waiting to start, per channel niche (discovery keeps at most a night's worth each).
export function pendingAutoJobs(db: DatabaseSync): Map<string, number> {
  const rows = db
    .prepare(
      `SELECT s.niche AS niche, COUNT(*) AS n FROM jobs j JOIN sources s ON s.id = j.source_id
       WHERE j.status = 'pending' AND j.origin = 'auto' GROUP BY s.niche`,
    )
    .all();
  return new Map(rows.map((row) => [String(row.niche), Number(row.n)]));
}

// The newest job for a video, so discovery never queues it twice.
export function jobForUrl(db: DatabaseSync, url: string): Job | null {
  const row = db
    .prepare('SELECT * FROM jobs WHERE url = ? ORDER BY created_at DESC LIMIT 1')
    .get(url);
  return row ? toJob(row) : null;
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

// Retry from the app: queued again as a job you started, so a found stream runs now rather than
// waiting for the next nightly window. A live cut stays one: it keeps its place ahead of the queue,
// and its Shorts still post as live ones.
// Its old step states go (a cancelled job's cancel pseudo-step among them), or the Queue would show
// the last run's phases while the new run starts. Freed files are downloaded again, so the job no
// longer counts as freed.
export function retryNow(db: DatabaseSync, id: string): void {
  db.prepare(
    `UPDATE jobs SET status = 'pending', freed_at = NULL, step_states = '{}',
       origin = CASE origin WHEN 'live' THEN 'live' ELSE 'manual' END WHERE id = ?`,
  ).run(id);
}

// Queue › Delete on a failed job: its decisions and posts go with it (ON DELETE CASCADE).
export function deleteJob(db: DatabaseSync, id: string): void {
  db.prepare('DELETE FROM jobs WHERE id = ?').run(id);
}

export function setJobStatus(db: DatabaseSync, id: string, status: Status): void {
  db.prepare('UPDATE jobs SET status = ? WHERE id = ?').run(status, id);
}

// The style version a job was designed with (null: the checked-in profile), for the Stats screen.
export function setJobStyleVersion(db: DatabaseSync, id: string, version: string | null): void {
  db.prepare('UPDATE jobs SET style_version = ? WHERE id = ?').run(version, id);
}

export function jobStyleVersions(db: DatabaseSync): Map<string, string | null> {
  const rows = db.prepare('SELECT id, style_version FROM jobs').all();
  return new Map(
    rows.map((row) => [String(row.id), row.style_version ? String(row.style_version) : null]),
  );
}

// The queue: live cuts first (they go stale), then jobs you started, then (when `allowAuto`) ones
// found automatically; oldest first.
export function nextPendingJob(db: DatabaseSync, { allowAuto = true } = {}): Job | null {
  const row = db
    .prepare(
      `SELECT * FROM jobs WHERE status = 'pending' AND (origin <> 'auto' OR ?)
       ORDER BY origin <> 'live', origin = 'auto', created_at, rowid LIMIT 1`,
    )
    .get(allowAuto ? 1 : 0);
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
