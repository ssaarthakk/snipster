// Live moments (15c): a chat spike on a live stream, and the cut queued for it (15d).
import type { DatabaseSync } from 'node:sqlite';

// `at`, `cutStart`: epoch ms.
export type LiveMoment = {
  readonly sourceId: string;
  readonly at: number;
  readonly ratio: number;
};

export function addLiveMoment(db: DatabaseSync, moment: LiveMoment): number {
  const result = db
    .prepare('INSERT INTO live_moments (source_id, at, ratio) VALUES (?, ?, ?)')
    .run(moment.sourceId, moment.at, moment.ratio);
  return Number(result.lastInsertRowid);
}

export function setLiveCut(db: DatabaseSync, id: number, jobId: string, cutStart: number): void {
  db.prepare('UPDATE live_moments SET job_id = ?, cut_start = ? WHERE id = ?').run(
    jobId,
    cutStart,
    id,
  );
}

// The newest moment of a source (to keep one spike from being logged twice), or null.
export function lastLiveMoment(db: DatabaseSync, sourceId: string): number | null {
  const row = db
    .prepare('SELECT MAX(at) AS at FROM live_moments WHERE source_id = ?')
    .get(sourceId);
  return row?.at === null || row?.at === undefined ? null : Number(row.at);
}

// A source's cuts since `since` (epoch ms): the channel's cap for the day. A cut whose job failed
// (or was deleted after failing) made no Short, so it doesn't count.
export function liveCutsSince(db: DatabaseSync, sourceId: string, since: number): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM live_moments m JOIN jobs j ON j.id = m.job_id
       WHERE m.source_id = ? AND m.at >= ? AND j.status <> 'failed'`,
    )
    .get(sourceId, since);
  return Number(row?.n ?? 0);
}

// The moment a job was cut for, or null when the job is not a live cut. A job stays a live cut
// whatever its origin became (Retry), since its file is one.
export function liveMomentOf(
  db: DatabaseSync,
  jobId: string,
): (LiveMoment & { readonly cutStart: number }) | null {
  const row = db
    .prepare('SELECT source_id, at, ratio, cut_start FROM live_moments WHERE job_id = ?')
    .get(jobId);
  return row
    ? {
        sourceId: String(row.source_id),
        at: Number(row.at),
        ratio: Number(row.ratio),
        cutStart: Number(row.cut_start),
      }
    : null;
}

// When each live job's cut starts (epoch ms), for the poster's same-moment check.
export function liveCutStarts(db: DatabaseSync): Map<string, number> {
  const rows = db
    .prepare('SELECT job_id, cut_start FROM live_moments WHERE job_id IS NOT NULL')
    .all();
  return new Map(rows.map((row) => [String(row.job_id), Number(row.cut_start)]));
}
