// Posted Shorts' first-week stats from YouTube Analytics (Phase 8), one row per post, replaced on
// each pull until it is final.
import type { DatabaseSync } from 'node:sqlite';
import { type PostStats, PostStatsSchema } from '@snipster/shared';

export function savePostStats(db: DatabaseSync, postId: string, stats: PostStats): void {
  db.prepare(
    `INSERT INTO post_stats (post_id, value) VALUES (?, ?)
     ON CONFLICT (post_id) DO UPDATE SET value = excluded.value`,
  ).run(postId, JSON.stringify(stats));
}

export function listPostStats(db: DatabaseSync): Map<string, PostStats> {
  const rows = db.prepare('SELECT post_id, value FROM post_stats').all();
  return new Map(
    rows.map((row) => [String(row.post_id), PostStatsSchema.parse(JSON.parse(String(row.value)))]),
  );
}
