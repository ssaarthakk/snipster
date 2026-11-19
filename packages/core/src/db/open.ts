import { DatabaseSync } from 'node:sqlite';

// Append-only: each entry upgrades the schema by one version (tracked in PRAGMA user_version).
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
  // Phase 7: YouTube channels (one per niche), posts, alerts, the quota ledger; where a job came
  // from (manual or found automatically) and each source's resolved channel/user id.
  `CREATE TABLE channels (
     niche TEXT PRIMARY KEY,
     channel_id TEXT NOT NULL UNIQUE,
     title TEXT NOT NULL,
     refresh_token TEXT NOT NULL,
     status TEXT NOT NULL,
     paused_until TEXT
   );
   CREATE TABLE posts (
     id TEXT PRIMARY KEY,
     job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
     nn TEXT NOT NULL,
     niche TEXT NOT NULL,
     slot_at TEXT NOT NULL,
     state TEXT NOT NULL,
     title TEXT NOT NULL,
     video_id TEXT,
     ref TEXT NOT NULL,
     error TEXT,
     attempts INTEGER NOT NULL DEFAULT 0,
     is_short INTEGER,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE alerts (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     kind TEXT NOT NULL,
     message TEXT NOT NULL,
     created_at TEXT NOT NULL,
     dismissed INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE quota (day TEXT PRIMARY KEY, uploads INTEGER NOT NULL, units INTEGER NOT NULL);
   ALTER TABLE jobs ADD COLUMN origin TEXT NOT NULL DEFAULT 'manual';
   ALTER TABLE sources ADD COLUMN external_id TEXT;`,
  // Phase 8: each posted Short's first-week stats, the style versions learned from them, and the
  // version each job was designed with (null: the checked-in profile).
  `CREATE TABLE post_stats (
     post_id TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
     value TEXT NOT NULL
   );
   CREATE TABLE style_versions (
     id TEXT PRIMARY KEY,
     niche TEXT NOT NULL,
     created_at TEXT NOT NULL,
     based_on INTEGER NOT NULL,
     active INTEGER NOT NULL,
     profile TEXT NOT NULL
   );
   ALTER TABLE jobs ADD COLUMN style_version TEXT;`,
  // Marketing samples: a source with posting off is clipped but never posted to YouTube.
  'ALTER TABLE sources ADD COLUMN post INTEGER NOT NULL DEFAULT 1;',
  // Temporary: marketing Shorts uploaded to Google Drive (see db/drive.ts).
  `CREATE TABLE drive_uploads (
     job_id TEXT NOT NULL,
     nn TEXT NOT NULL,
     file_id TEXT,
     link TEXT,
     attempts INTEGER NOT NULL DEFAULT 0,
     error TEXT,
     updated_at TEXT NOT NULL,
     PRIMARY KEY (job_id, nn)
   );`,
  // A learned style version is judged once against the one it replaced (kept or rolled back).
  'ALTER TABLE style_versions ADD COLUMN judged INTEGER NOT NULL DEFAULT 0;',
  // 15c/15d: chat spikes on live streams; job_id once the moment was cut (cut_start: epoch ms).
  `CREATE TABLE live_moments (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     source_id TEXT NOT NULL,
     at INTEGER NOT NULL,
     ratio REAL NOT NULL,
     job_id TEXT,
     cut_start INTEGER
   );`,
  // Retry used to turn a live cut into a job you started: it then credited its local file in the
  // description and lost its place in the queue. Those jobs are live cuts again.
  `UPDATE jobs SET origin = 'live'
   WHERE id IN (SELECT job_id FROM live_moments WHERE job_id IS NOT NULL);`,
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
