// The installed app's first start on a PC that ran Snipster from the repo (Phase 12): the dev
// daemon is stopped (two daemons would both post), then the database is backed up before the
// installed daemon opens it. It runs once; a marker in the data folder says it's done. The
// installed daemon then rewrites the start-at-login entry to point at the installed app.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readInfo } from './daemon-client.ts';

const MARKER = 'installed.json';
// SQLite keeps recent writes in these until a checkpoint: they belong to the backup.
const DB_FILES = ['', '-wal', '-shm'];

export const backupName = (now: Date) => `snipster.db.bak-${now.toISOString().slice(0, 10)}`;

export async function switchOver({
  dataDir,
  now,
  stop,
}: {
  readonly dataDir: string;
  readonly now: Date;
  // Stops a process and its children (the dev daemon's ffmpeg, yt-dlp and worker).
  readonly stop: (pid: number) => Promise<void>;
}): Promise<void> {
  const db = join(dataDir, 'snipster.db');
  if (existsSync(join(dataDir, MARKER)) || !existsSync(db)) {
    return;
  }
  const info = await readInfo(dataDir);
  if (info) {
    await stop(info.pid);
  }
  for (const suffix of DB_FILES) {
    if (existsSync(db + suffix)) {
      await copyFile(db + suffix, join(dataDir, backupName(now) + suffix));
    }
  }
  await writeFile(join(dataDir, MARKER), JSON.stringify({ at: now.toISOString() }));
}

// Nothing left to stop is fine.
const taskkill = (args: readonly string[]) =>
  new Promise<void>((resolve) => {
    spawn('taskkill', [...args, '/T', '/F'], { windowsHide: true })
      .on('exit', () => resolve())
      .on('error', () => resolve());
  });

// Stops a process and its children.
export const stopTree = (pid: number) => taskkill(['/PID', String(pid)]);

// Stops every worker and its Python, including those whose daemon already died.
export const stopWorkers = () => taskkill(['/IM', 'snipster-worker.exe']);
