import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { type Source, type SourceInput, SourceSchema } from '@snipster/shared';

type Row = Record<string, unknown>;

const toSource = (row: Row): Source =>
  SourceSchema.parse({
    id: row.id,
    name: row.name,
    // Stored as '' (the column predates "Other" sources and is NOT NULL).
    channelUrl: row.channel_url === '' ? null : row.channel_url,
    niche: row.niche,
    allowed: row.allowed === 1,
    post: row.post === 1,
    cam: row.cam === null ? null : JSON.parse(String(row.cam)),
  });

export function listSources(db: DatabaseSync): Source[] {
  return db.prepare('SELECT * FROM sources ORDER BY name COLLATE NOCASE, id').all().map(toSource);
}

export function getSource(db: DatabaseSync, id: string): Source | null {
  const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(id);
  return row ? toSource(row) : null;
}

// Inserts a new source, or replaces the one with the same id. A new channel link forgets the
// resolved channel id (discovery looks it up again).
export function saveSource(db: DatabaseSync, source: SourceInput & { id?: string }): Source {
  const id = source.id ?? randomUUID();
  db.prepare(
    `INSERT INTO sources (id, name, channel_url, niche, allowed, post, cam)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, niche = excluded.niche,
       allowed = excluded.allowed, post = excluded.post, cam = excluded.cam,
       external_id = CASE WHEN channel_url = excluded.channel_url THEN external_id END,
       channel_url = excluded.channel_url`,
  ).run(
    id,
    source.name,
    source.channelUrl ?? '',
    source.niche,
    source.allowed ? 1 : 0,
    source.post ? 1 : 0,
    source.cam ? JSON.stringify(source.cam) : null,
  );
  return SourceSchema.parse({ ...source, id });
}

// Discovery (Phase 7): the source's channel or user id, once looked up from its link.
export function sourceExternalId(db: DatabaseSync, id: string): string | null {
  const row = db.prepare('SELECT external_id FROM sources WHERE id = ?').get(id);
  return row?.external_id === null || row?.external_id === undefined
    ? null
    : String(row.external_id);
}

export function setSourceExternalId(db: DatabaseSync, id: string, externalId: string): void {
  db.prepare('UPDATE sources SET external_id = ? WHERE id = ?').run(externalId, id);
}

export function deleteSource(db: DatabaseSync, id: string): void {
  db.prepare('DELETE FROM sources WHERE id = ?').run(id);
}
