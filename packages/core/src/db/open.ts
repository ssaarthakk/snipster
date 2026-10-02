import { DatabaseSync } from 'node:sqlite';

// Append-only: each entry upgrades the schema by one version (tracked in PRAGMA user_version).
// Later phases add their tables (posts, …) as new entries.
const MIGRATIONS: readonly string[] = [
  `CREATE TABLE jobs (
     id TEXT PRIMARY KEY,
     url TEXT NOT NULL,
     status TEXT NOT NULL,
     created_at TEXT NOT NULL,
     step_states TEXT NOT NULL DEFAULT '{}'
   );`,
  // Phase 6: sources, your decisions on finished Shorts, and app settings.
  `CREATE TABLE sources (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     channel_url TEXT NOT NULL,
     niche TEXT NOT NULL,
     allowed INTEGER NOT NULL,
     cam TEXT
   );
   ALTER TABLE jobs ADD COLUMN source_id TEXT REFERENCES sources(id) ON DELETE SET NULL;
   CREATE TABLE clip_decisions (
     job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
     nn TEXT NOT NULL,
     decision TEXT NOT NULL,
     decided_at TEXT NOT NULL,
     PRIMARY KEY (job_id, nn)
   );
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  // When a finished job's source video and audio were deleted to free disk space.
  'ALTER TABLE jobs ADD COLUMN freed_at TEXT;',
];

function migrate(db: DatabaseSync): void {
  const row = db.prepare('PRAGMA user_version').get();
  const current = Number(row?.user_version ?? 0);
  for (const [index, sql] of MIGRATIONS.entries()) {
    if (index < current) {
      continue;
    }
    db.exec('BEGIN');
    try {
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${index + 1}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw new Error(`Database migration ${index + 1} failed`, { cause: error });
    }
  }
}

// Only the daemon opens the database (ADR-0001).
export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}
