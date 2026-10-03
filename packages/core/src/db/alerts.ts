// Alerts the daemon raises for you (product-plan §10 Notifications): shown in the app and as
// desktop notifications. The same alert is raised at most once an hour.
import type { DatabaseSync } from 'node:sqlite';
import { type Alert, AlertSchema } from '@snipster/shared';

const REPEAT_MS = 60 * 60_000;

type Row = Record<string, unknown>;
const toAlert = (row: Row): Alert =>
  AlertSchema.parse({
    id: row.id,
    kind: row.kind,
    message: row.message,
    createdAt: row.created_at,
  });

// The new alert, or null when the same one was raised less than an hour ago.
export function addAlert(
  db: DatabaseSync,
  alert: Pick<Alert, 'kind' | 'message'>,
  now: Date,
): Alert | null {
  const since = new Date(now.getTime() - REPEAT_MS).toISOString();
  const recent = db
    .prepare('SELECT 1 FROM alerts WHERE kind = ? AND message = ? AND created_at > ?')
    .get(alert.kind, alert.message, since);
  if (recent) {
    return null;
  }
  const row = db
    .prepare('INSERT INTO alerts (kind, message, created_at) VALUES (?, ?, ?) RETURNING *')
    .get(alert.kind, alert.message, now.toISOString());
  return row ? toAlert(row) : null;
}

// Not dismissed, newest first.
export function listAlerts(db: DatabaseSync): Alert[] {
  return db
    .prepare('SELECT * FROM alerts WHERE dismissed = 0 ORDER BY created_at DESC, id DESC')
    .all()
    .map(toAlert);
}

export function dismissAlert(db: DatabaseSync, id: number): void {
  db.prepare('UPDATE alerts SET dismissed = 1 WHERE id = ?').run(id);
}

// When an alert of this kind was last raised (dismissed or not), or null.
export function lastAlertAt(db: DatabaseSync, kind: string): string | null {
  const row = db.prepare('SELECT MAX(created_at) AS at FROM alerts WHERE kind = ?').get(kind);
  return row?.at === null || row?.at === undefined ? null : String(row.at);
}
