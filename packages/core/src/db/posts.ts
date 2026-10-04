// Posts: a Short scheduled on its niche's channel, and how far its upload got (Phase 7).
import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { type Post, PostSchema } from '@snipster/shared';

type Row = Record<string, unknown>;

const toPost = (row: Row): Post =>
  PostSchema.parse({
    id: row.id,
    jobId: row.job_id,
    nn: row.nn,
    niche: row.niche,
    slotAt: row.slot_at,
    state: row.state,
    title: row.title,
    videoId: row.video_id ?? null,
    ref: row.ref,
    error: row.error ?? null,
    attempts: row.attempts,
    isShort: row.is_short === null || row.is_short === undefined ? null : row.is_short === 1,
  });

type NewPost = Pick<Post, 'jobId' | 'nn' | 'niche' | 'slotAt' | 'title'>;

// In the description: finds the upload again if YouTube's answer to it was lost.
export const newRef = () => `sn-${randomBytes(4).toString('hex')}`;

export function insertPost(db: DatabaseSync, post: NewPost): Post {
  const id = randomUUID();
  const ref = newRef();
  db.prepare(
    `INSERT INTO posts (id, job_id, nn, niche, slot_at, state, title, ref, updated_at)
     VALUES (?, ?, ?, ?, ?, 'scheduled', ?, ?, ?)`,
  ).run(
    id,
    post.jobId,
    post.nn,
    post.niche,
    post.slotAt,
    post.title,
    ref,
    new Date().toISOString(),
  );
  return getPost(db, id);
}

export function getPost(db: DatabaseSync, id: string): Post {
  const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  if (!row) {
    throw new Error(`Post not found: ${id}`);
  }
  return toPost(row);
}

// All posts, by slot.
export function listPosts(db: DatabaseSync): Post[] {
  return db.prepare('SELECT * FROM posts ORDER BY slot_at, id').all().map(toPost);
}

type PostChange = Partial<
  Pick<Post, 'state' | 'videoId' | 'error' | 'attempts' | 'isShort' | 'slotAt' | 'ref'>
>;

const COLUMNS: Record<keyof PostChange, string> = {
  state: 'state',
  videoId: 'video_id',
  error: 'error',
  attempts: 'attempts',
  isShort: 'is_short',
  slotAt: 'slot_at',
  ref: 'ref',
};

export function updatePost(db: DatabaseSync, id: string, change: PostChange): Post {
  const entries = Object.entries(change) as [keyof PostChange, Post[keyof PostChange]][];
  const sets = entries.map(([key]) => `${COLUMNS[key]} = ?`);
  const values = entries.map(([, value]) => (typeof value === 'boolean' ? Number(value) : value));
  db.prepare(`UPDATE posts SET ${[...sets, 'updated_at = ?'].join(', ')} WHERE id = ?`).run(
    ...values,
    new Date().toISOString(),
    id,
  );
  return getPost(db, id);
}

// A post taken back before it was uploaded (you cleared or rejected its Short).
export function deletePost(db: DatabaseSync, id: string): void {
  db.prepare('DELETE FROM posts WHERE id = ?').run(id);
}
