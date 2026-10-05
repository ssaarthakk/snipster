// The app is a client of the daemon (ADR-0001): find it through daemon.json, start it if needed.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  DAEMON_INFO_FILE,
  type DaemonEvent,
  DaemonEventSchema,
  type DaemonInfo,
  DaemonInfoSchema,
} from '@snipster/shared';

const START_TIMEOUT_MS = 10_000;
const RECONNECT_MS = 3_000;

export type DaemonCall = { method: string; path: string; body?: unknown };

// How to start the daemon: mise's Node on the sources while developing; the installed app's own
// executable on the bundled daemon, with its environment (daemon-env.ts), when installed.
export type Launch = {
  readonly command: string;
  readonly args: readonly string[];
  readonly env?: Readonly<Record<string, string | undefined>>;
};

export const dataDir = () =>
  process.env.SNIPSTER_HOME ?? join(process.env.LOCALAPPDATA ?? homedir(), 'Snipster');

export async function readInfo(dir = dataDir()): Promise<DaemonInfo | undefined> {
  const path = join(dir, DAEMON_INFO_FILE);
  if (!existsSync(path)) {
    return undefined;
  }
  const parsed = DaemonInfoSchema.safeParse(JSON.parse(await readFile(path, 'utf8')));
  return parsed.success ? parsed.data : undefined;
}

export async function isHealthy(info: DaemonInfo): Promise<boolean> {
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
export function startDaemon(launch: Launch): void {
  mkdirSync(dataDir(), { recursive: true });
  const log = openSync(join(dataDir(), 'daemon.log'), 'a');
  // Without its own env, the daemon inherits this process's (Node's default).
  spawn(launch.command, launch.args, {
    detached: true,
    stdio: ['ignore', log, log],
    windowsHide: true,
    env: launch.env,
  }).unref();
}

async function ensureDaemon(launch: Launch): Promise<DaemonInfo> {
  const current = await readInfo();
  if (current && (await isHealthy(current))) {
    return current;
  }
  startDaemon(launch);
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const info = await readInfo();
    // Any daemon that answers: a busy one that missed the first check keeps the lock, and the
    // daemon just started exits.
    if (info && (await isHealthy(info))) {
      return info;
    }
  }
  throw new Error(`The daemon did not start; see ${join(dataDir(), 'daemon.log')}`);
}

// Concurrent callers (React runs effects twice in dev) must share one start, or each spawns a daemon.
let pending: Promise<DaemonInfo> | undefined;
async function sharedEnsureDaemon(launch: Launch): Promise<DaemonInfo> {
  pending ??= ensureDaemon(launch);
  try {
    return await pending;
  } finally {
    pending = undefined;
  }
}

// One API call to the daemon (starting it if needed). The answer is checked by the caller's schema.
export async function callDaemon(
  launch: Launch,
  { method, path, body }: DaemonCall,
): Promise<unknown> {
  const info = await sharedEnsureDaemon(launch);
  const response = await fetch(`http://127.0.0.1:${info.port}${path}`, {
    method,
    headers: { authorization: `Bearer ${info.token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (response.status === 204) {
    return null;
  }
  const json: unknown = await response.json();
  if (!response.ok) {
    const hasMessage = typeof json === 'object' && json !== null && 'error' in json;
    throw new Error(hasMessage ? String(json.error) : `Daemon answered ${response.status}`);
  }
  return json;
}

// Reads one connection's events (one JSON per "data:" line) until the stream ends.
async function readEvents(response: Response, onEvent: (event: DaemonEvent) => void) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of response.body ?? []) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines.filter((l) => l.startsWith('data: '))) {
      const event = DaemonEventSchema.safeParse(JSON.parse(line.slice('data: '.length)));
      if (event.success) {
        onEvent(event.data);
      }
    }
  }
}

// The daemon's live events, reconnecting when the stream drops.
export async function followEvents(launch: Launch, onEvent: (event: DaemonEvent) => void) {
  for (;;) {
    try {
      const info = await sharedEnsureDaemon(launch);
      const response = await fetch(`http://127.0.0.1:${info.port}/events?token=${info.token}`);
      if (!response.ok) {
        throw new Error(`/events answered ${response.status}`);
      }
      await readEvents(response, onEvent);
    } catch (error) {
      // The daemon restarted or the stream dropped: say why, then reconnect.
      process.stderr.write(`events: ${error instanceof Error ? error.message : String(error)}\n`);
    }
    await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
  }
}
