// Temporary (marketing samples via Drive): remove with the rest of the Drive delivery, see
// docs/plans/2026-10-11-marketing-drive-samples.md "Removing Drive later".
// Each marketing Short's Drive upload: its share link once uploaded, or how many tries failed.
import type { DatabaseSync } from 'node:sqlite';

export type DriveUpload = {
  readonly link: string | null;
  readonly attempts: number;
};

type ShortRef = { readonly jobId: string; readonly nn: string };

// Keyed "jobId/nn".
export function listDriveUploads(db: DatabaseSync): Map<string, DriveUpload> {
  const rows = db.prepare('SELECT job_id, nn, link, attempts FROM drive_uploads').all();
  return new Map(
    rows.map((row) => [
      `${String(row.job_id)}/${String(row.nn)}`,
      {
        link: row.link === null ? null : String(row.link),
        attempts: Number(row.attempts),
      },
    ]),
  );
}

export function saveDriveLink(
  db: DatabaseSync,
  { jobId, nn, fileId, link }: ShortRef & { readonly fileId: string; readonly link: string },
  now: Date,
): void {
  db.prepare(
    `INSERT INTO drive_uploads (job_id, nn, file_id, link, error, updated_at)
     VALUES (?, ?, ?, ?, NULL, ?)
     ON CONFLICT (job_id, nn) DO UPDATE SET file_id = excluded.file_id, link = excluded.link,
       error = NULL, updated_at = excluded.updated_at`,
  ).run(jobId, nn, fileId, link, now.toISOString());
}

// The number of failed tries so far, this one included.
export function countDriveFailure(
  db: DatabaseSync,
  { jobId, nn, error }: ShortRef & { readonly error: string },
  now: Date,
): number {
  const row = db
    .prepare(
      `INSERT INTO drive_uploads (job_id, nn, attempts, error, updated_at) VALUES (?, ?, 1, ?, ?)
       ON CONFLICT (job_id, nn) DO UPDATE SET attempts = attempts + 1, error = excluded.error,
         updated_at = excluded.updated_at
       RETURNING attempts`,
    )
    .get(jobId, nn, error, now.toISOString());
  return Number(row?.attempts);
}
