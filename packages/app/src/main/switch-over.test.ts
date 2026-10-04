import { existsSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backupName, switchOver } from './switch-over.ts';

const NOW = new Date('2026-10-04T13:30:00Z');

// A data folder from the dev setup: the database (with SQLite's WAL file) and a running daemon.
async function devData() {
  const dir = await mkdtemp(join(tmpdir(), 'snipster-switch-'));
  await writeFile(join(dir, 'snipster.db'), 'db');
  await writeFile(join(dir, 'snipster.db-wal'), 'wal');
  await writeFile(
    join(dir, 'daemon.json'),
    JSON.stringify({ port: 1, token: 'token-1234567890abcdef', pid: 4242 }),
  );
  const stopped: number[] = [];
  return { dir, stopped, stop: async (pid: number) => void stopped.push(pid) };
}

describe('switching from the dev setup to the installed app', () => {
  it('stops the dev daemon, then backs up the database with its WAL file', async () => {
    const { dir, stopped, stop } = await devData();
    await switchOver({ dataDir: dir, now: NOW, stop });
    expect(stopped).toEqual([4242]);
    expect(await readFile(join(dir, `${backupName(NOW)}`), 'utf8')).toBe('db');
    expect(await readFile(join(dir, `${backupName(NOW)}-wal`), 'utf8')).toBe('wal');
  });

  it('happens once: later starts leave the daemon and the data alone', async () => {
    const { dir, stopped, stop } = await devData();
    await switchOver({ dataDir: dir, now: NOW, stop });
    await switchOver({ dataDir: dir, now: new Date('2026-10-05T00:00:00Z'), stop });
    expect(stopped).toEqual([4242]);
    expect(existsSync(join(dir, backupName(new Date('2026-10-05T00:00:00Z'))))).toBe(false);
  });

  it('does nothing on a new PC with no data yet', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'snipster-fresh-'));
    const stopped: number[] = [];
    await switchOver({ dataDir: dir, now: NOW, stop: async (pid) => void stopped.push(pid) });
    expect(stopped).toEqual([]);
  });

  it('names the backup by date', () => {
    expect(backupName(NOW)).toBe('snipster.db.bak-2026-10-04');
  });
});
