import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { type Source, type SourceInput, SourceSchema } from '@snipster/shared';

type Row = Record<string, unknown>;

const toSource = (row: Row): Source =>
  SourceSchema.parse({
    id: row.id,
    name: row.name,
    channelUrl: row.channel_url,
    niche: row.niche,
    allowed: row.allowed === 1,
    cam: row.cam === null ? null : JSON.parse(String(row.cam)),
  });

export function listSources(db: DatabaseSync): Source[] {
  return db.prepare('SELECT * FROM sources ORDER BY name COLLATE NOCASE, id').all().map(toSource);
}

export function getSource(db: DatabaseSync, id: string): Source | null {
  const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(id);
  return row ? toSource(row) : null;
}

// Inserts a new source, or replaces the one with the same id.
export function saveSource(db: DatabaseSync, source: SourceInput & { id?: string }): Source {
  const id = source.id ?? randomUUID();
  db.prepare(
    `INSERT INTO sources (id, name, channel_url, niche, allowed, cam) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, channel_url = excluded.channel_url,
       niche = excluded.niche, allowed = excluded.allowed, cam = excluded.cam`,
  ).run(
    id,
    source.name,
    source.channelUrl,
    source.niche,
    source.allowed ? 1 : 0,
    source.cam ? JSON.stringify(source.cam) : null,
  );
  return SourceSchema.parse({ ...source, id });
}

export function deleteSource(db: DatabaseSync, id: string): void {
  db.prepare('DELETE FROM sources WHERE id = ?').run(id);
}
