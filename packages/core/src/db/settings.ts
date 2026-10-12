import type { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SETTINGS, type Settings, SettingsSchema } from '@snipster/shared';
import type { z } from 'zod';

function readRow(db: DatabaseSync, key: string): unknown {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? JSON.parse(String(row.value)) : null;
}

function writeRow(db: DatabaseSync, key: string, value: unknown): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  ).run(key, JSON.stringify(value));
}

const KEY = 'app';

export function readSettings(db: DatabaseSync): Settings {
  const saved = readRow(db, KEY);
  return saved === null ? DEFAULT_SETTINGS : SettingsSchema.parse(saved);
}

// Validated before saving, so a bad request never reaches the jobs.
export function writeSettings(db: DatabaseSync, settings: Settings): void {
  writeRow(db, KEY, SettingsSchema.parse(settings));
}

// API credentials (the Google OAuth client, the Twitch app) live in their own rows: the app's
// settings are sent to the renderer, these never are. drive: temporary (marketing samples).
type SecretName = 'google' | 'twitch' | 'drive';

// The secret, or null when it was never saved (or no longer fits its schema).
export function readSecret<T>(db: DatabaseSync, name: SecretName, schema: z.ZodType<T>): T | null {
  const parsed = schema.safeParse(readRow(db, `secret:${name}`));
  return parsed.success ? parsed.data : null;
}

export function writeSecret(db: DatabaseSync, name: SecretName, value: unknown): void {
  writeRow(db, `secret:${name}`, value);
}
