import { DatabaseSync } from 'node:sqlite';

// Append-only: each entry upgrades the schema by one version (tracked in PRAGMA user_version).
// Later phases add their tables (clips, sources, posts, …) as new entries.
const MIGRATIONS: readonly string[] = [
  `CREATE TABLE jobs (
     id TEXT PRIMARY KEY,
     url TEXT NOT NULL,
     status TEXT NOT NULL,
     created_at TEXT NOT NULL,
     step_states TEXT NOT NULL DEFAULT '{}'
   );`,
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
