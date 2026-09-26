// The app is a client of the daemon (ADR-0001): find it through daemon.json, start it if needed.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  DAEMON_INFO_FILE,
  type DaemonInfo,
  DaemonInfoSchema,
  type StatusResponse,
  StatusResponseSchema,
} from '@snipster/shared';

const START_TIMEOUT_MS = 10_000;

const dataDir = () =>
  process.env.SNIPSTER_HOME ?? join(process.env.LOCALAPPDATA ?? homedir(), 'Snipster');

async function readInfo(): Promise<DaemonInfo | undefined> {
  const path = join(dataDir(), DAEMON_INFO_FILE);
  if (!existsSync(path)) {
    return undefined;
  }
  const parsed = DaemonInfoSchema.safeParse(JSON.parse(await readFile(path, 'utf8')));
  return parsed.success ? parsed.data : undefined;
}

async function isHealthy(info: DaemonInfo): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${info.port}/health`, {
      headers: { authorization: `Bearer ${info.token}` },
      signal: AbortSignal.timeout(1000),
    });
    return response.ok;
  } catch {
    return false; // nothing listening: daemon.json is left over from a daemon that exited
  }
}

// Detached with its own log file, so the daemon keeps running when the window closes. It cannot go
// through core's process wrapper: the app never imports core, and this process must outlive the call.
function startDaemon(daemonEntry: string): void {
  mkdirSync(dataDir(), { recursive: true });
  const log = openSync(join(dataDir(), 'daemon.log'), 'a');
  spawn('node', [daemonEntry], {
    detached: true,
    stdio: ['ignore', log, log],
    windowsHide: true,
  }).unref();
}

async function ensureDaemon(daemonEntry: string): Promise<DaemonInfo> {
  const current = await readInfo();
  if (current && (await isHealthy(current))) {
    return current;
  }
  startDaemon(daemonEntry);
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const info = await readInfo();
    if (info && info.pid !== current?.pid && (await isHealthy(info))) {
      return info;
    }
  }
  throw new Error(`The daemon did not start; see ${join(dataDir(), 'daemon.log')}`);
}

// Concurrent callers (React runs effects twice in dev) must share one start, or each spawns a daemon.
let pending: Promise<DaemonInfo> | undefined;
async function sharedEnsureDaemon(daemonEntry: string): Promise<DaemonInfo> {
  pending ??= ensureDaemon(daemonEntry);
  try {
    return await pending;
  } finally {
    pending = undefined;
  }
}

export async function fetchStatus(daemonEntry: string): Promise<StatusResponse> {
  const info = await sharedEnsureDaemon(daemonEntry);
  const response = await fetch(`http://127.0.0.1:${info.port}/status`, {
    headers: { authorization: `Bearer ${info.token}` },
  });
  if (!response.ok) {
    throw new Error(`Daemon /status answered ${response.status}`);
  }
  return StatusResponseSchema.parse(await response.json());
}
