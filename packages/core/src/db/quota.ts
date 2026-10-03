// The YouTube quota ledger: uploads and API units spent per quota day (midnight Pacific), so the
// daemon stops before Google refuses (product-plan §6 S12).
import type { DatabaseSync } from 'node:sqlite';

type Usage = { readonly uploads: number; readonly units: number };

export function recordQuota(db: DatabaseSync, day: string, used: Usage): void {
  db.prepare(
    `INSERT INTO quota (day, uploads, units) VALUES (?, ?, ?)
     ON CONFLICT (day) DO UPDATE SET uploads = uploads + excluded.uploads,
       units = units + excluded.units`,
  ).run(day, used.uploads, used.units);
}

export function quotaUsed(db: DatabaseSync, day: string): Usage {
  const row = db.prepare('SELECT uploads, units FROM quota WHERE day = ?').get(day);
  return { uploads: Number(row?.uploads ?? 0), units: Number(row?.units ?? 0) };
}
