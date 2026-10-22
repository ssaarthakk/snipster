// Style versions learned from your own Shorts (Phase 8). At most one is active per niche; with none,
// jobs use the checked-in styles/<niche>.profile.json. Old versions stay for rollback.
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { type StyleVersion, StyleVersionSchema } from '@snipster/shared';

type Row = Record<string, unknown>;

const toVersion = (row: Row): StyleVersion =>
  StyleVersionSchema.parse({
    id: row.id,
    niche: row.niche,
    createdAt: row.created_at,
    basedOn: row.based_on,
    active: row.active === 1,
    judged: row.judged === 1,
    profile: JSON.parse(String(row.profile)),
  });

type NewVersion = Pick<StyleVersion, 'niche' | 'basedOn' | 'profile'>;

// The new version becomes the niche's active one. (Inserted inactive, then switched in one update:
// a crash in between leaves a harmless inactive version.)
export function addStyleVersion(db: DatabaseSync, version: NewVersion, now: Date): StyleVersion {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO style_versions (id, niche, created_at, based_on, active, profile)
     VALUES (?, ?, ?, ?, 0, ?)`,
  ).run(id, version.niche, now.toISOString(), version.basedOn, JSON.stringify(version.profile));
  setActiveStyle(db, version.niche, id);
  return { ...version, id, createdAt: now.toISOString(), active: true, judged: false };
}

export function markJudged(db: DatabaseSync, id: string): void {
  db.prepare('UPDATE style_versions SET judged = 1 WHERE id = ?').run(id);
}

// Newest first.
export function listStyleVersions(db: DatabaseSync): StyleVersion[] {
  return db
    .prepare('SELECT * FROM style_versions ORDER BY created_at DESC, rowid DESC')
    .all()
    .map(toVersion);
}

export function activeStyleVersion(db: DatabaseSync, niche: string): StyleVersion | null {
  const row = db.prepare('SELECT * FROM style_versions WHERE niche = ? AND active = 1').get(niche);
  return row ? toVersion(row) : null;
}

// Makes a version of this niche the active one (null: back to the checked-in profile). False when
// the version doesn't exist or belongs to another niche.
export function setActiveStyle(db: DatabaseSync, niche: string, id: string | null): boolean {
  if (
    id !== null &&
    !db.prepare('SELECT 1 FROM style_versions WHERE id = ? AND niche = ?').get(id, niche)
  ) {
    return false;
  }
  db.prepare('UPDATE style_versions SET active = (id IS ?) WHERE niche = ?').run(id, niche);
  return true;
}
