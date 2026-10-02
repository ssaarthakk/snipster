import type { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SETTINGS, type Settings, SettingsSchema } from '@snipster/shared';

const KEY = 'app';

export function readSettings(db: DatabaseSync): Settings {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(KEY);
  return row ? SettingsSchema.parse(JSON.parse(String(row.value))) : DEFAULT_SETTINGS;
}

// Validated before saving, so a bad request never reaches the jobs.
export function writeSettings(db: DatabaseSync, settings: Settings): void {
  const value = JSON.stringify(SettingsSchema.parse(settings));
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  ).run(KEY, value);
}
