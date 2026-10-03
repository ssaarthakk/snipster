// YouTube channels: one per niche (Phase 7). The refresh token stays here; only the daemon reads it.
import type { DatabaseSync } from 'node:sqlite';
import { type Channel, ChannelSchema } from '@snipster/shared';

type Row = Record<string, unknown>;

const toChannel = (row: Row): Channel =>
  ChannelSchema.parse({
    niche: row.niche,
    channelId: row.channel_id,
    title: row.title,
    status: row.status,
    pausedUntil: row.paused_until ?? null,
  });

type NewChannel = Pick<Channel, 'niche' | 'channelId' | 'title'> & {
  readonly refreshToken: string;
};

// Connecting (again) replaces the niche's channel and clears any pause. The same YouTube channel
// can't serve two niches (unique channel_id).
export function saveChannel(db: DatabaseSync, channel: NewChannel): void {
  db.prepare(
    `INSERT INTO channels (niche, channel_id, title, refresh_token, status, paused_until)
     VALUES (?, ?, ?, ?, 'connected', NULL)
     ON CONFLICT (niche) DO UPDATE SET channel_id = excluded.channel_id, title = excluded.title,
       refresh_token = excluded.refresh_token, status = 'connected', paused_until = NULL`,
  ).run(channel.niche, channel.channelId, channel.title, channel.refreshToken);
}

export function listChannels(db: DatabaseSync): Channel[] {
  return db.prepare('SELECT * FROM channels ORDER BY niche').all().map(toChannel);
}

export function channelFor(db: DatabaseSync, niche: string): Channel | null {
  const row = db.prepare('SELECT * FROM channels WHERE niche = ?').get(niche);
  return row ? toChannel(row) : null;
}

export function channelToken(db: DatabaseSync, niche: string): string | null {
  const row = db.prepare('SELECT refresh_token FROM channels WHERE niche = ?').get(niche);
  return row ? String(row.refresh_token) : null;
}

// A connect (saveChannel) clears both; the poster sets one at a time.
export function setChannelStatus(
  db: DatabaseSync,
  niche: string,
  change: { readonly status?: Channel['status']; readonly pausedUntil?: string },
): void {
  db.prepare(
    `UPDATE channels SET status = COALESCE(?, status), paused_until = COALESCE(?, paused_until)
     WHERE niche = ?`,
  ).run(change.status ?? null, change.pausedUntil ?? null, niche);
}

export function deleteChannel(db: DatabaseSync, niche: string): void {
  db.prepare('DELETE FROM channels WHERE niche = ?').run(niche);
}
