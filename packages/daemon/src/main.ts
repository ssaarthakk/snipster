// The daemon: the only process that opens the database and runs jobs (ADR-0001), one at a time,
// with a live event stream for the app.
// Start: `node packages/daemon/src/main.ts` (the app starts it when it is not running).
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { constants, setPriority } from 'node:os';
import { join } from 'node:path';
import { grabFrame, jobIdFor, openDb, readSettings, runChecks, runProcess } from '@snipster/core';
import {
  DAEMON_INFO_FILE,
  type DaemonInfo,
  DaemonInfoSchema,
  type Settings,
} from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';
import { type ApiDeps, handleRequest } from './api.ts';
import { youtubeCheck } from './api-channels.ts';
import { startConnect } from './connect.ts';
import { createEventHub, type EventHub, serveEvents } from './events.ts';
import { startJobs } from './job-runtime.ts';
import { createLearner } from './learner.ts';
import { syncLoginItem } from './login-item.ts';
import { startLoops } from './loops.ts';
import { dataDir, jobDirOf, workerDir, ytDlp } from './paths.ts';
import { createSetup } from './setup.ts';
import { listNiches } from './style.ts';

async function isRunning(info: DaemonInfo): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${info.port}/health`, {
      headers: { authorization: `Bearer ${info.token}` },
      signal: AbortSignal.timeout(1000),
    });
    return response.ok;
  } catch {
    return false; // nothing listening: the file is left over from a daemon that exited
  }
}

async function readBody(request: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of request) {
    body += String(chunk);
  }
  return body;
}

async function respond(
  request: IncomingMessage,
  response: ServerResponse,
  deps: ApiDeps,
  hub: EventHub,
) {
  const url = new URL(request.url ?? '/', 'http://localhost');
  // EventSource can't send headers, so the live stream takes the token as a query parameter.
  if (url.pathname === '/events' && url.searchParams.get('token') === deps.token) {
    serveEvents(response, hub);
    return;
  }
  try {
    const result = await handleRequest(
      {
        method: request.method ?? 'GET',
        path: url.pathname,
        authorization: request.headers.authorization,
        body: await readBody(request),
      },
      deps,
    );
    response.writeHead(result.status, { 'content-type': 'application/json' });
    response.end(result.status === 204 ? undefined : JSON.stringify(result.body));
  } catch (error) {
    process.stderr.write(`daemon: ${error instanceof Error ? error.stack : String(error)}\n`);
    response.writeHead(500, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: 'internal error, see daemon log' }));
  }
}

// Failing to update the login entry never stops the daemon: an alert says why.
function keepLoginItem(notify: Notify, enabled: boolean): void {
  syncLoginItem(runProcess, enabled).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    raise(notify, 'startup', `Couldn't update Snipster's Windows startup entry: ${message}`);
  });
}

function settingsSaved(notify: Notify, settings: Settings): void {
  keepLoginItem(notify, settings.startAtLogin);
  // The sidebar shows whether posting is on, which the tray can change too.
  notify.publish({ type: 'changed', what: 'settings' });
}

// A daemon already answering at daemon.json's port: this one isn't needed.
async function alreadyRunning(infoPath: string): Promise<boolean> {
  if (!existsSync(infoPath)) {
    return false;
  }
  const previous = DaemonInfoSchema.safeParse(JSON.parse(readFileSync(infoPath, 'utf8')));
  if (previous.success && (await isRunning(previous.data))) {
    process.stdout.write(`daemon already running (pid ${previous.data.pid})\n`);
    return true;
  }
  return false;
}

type Base = Notify & { readonly http: typeof fetch };

function apiDeps(
  base: Base,
  wake: () => void,
  setup: ReturnType<typeof createSetup>,
  learn: ReturnType<typeof createLearner>,
): ApiDeps {
  const tools = { run: runProcess, workerDir, ytDlp, log: () => {} };
  return {
    db: base.db,
    token: randomBytes(24).toString('hex'),
    checks: async () => [
      ...(await runChecks(runProcess, { workerDir, ytDlp }, process.env)),
      youtubeCheck(base.db),
    ],
    niches: listNiches,
    jobFolder: jobIdFor,
    jobsDir: () => join(dataDir(), 'jobs'),
    grabFrame: (url, atS) => grabFrame(tools, url, atS),
    wake,
    connect: async (niche) => (await startConnect(base, niche)).authUrl,
    settingsSaved: (settings) => settingsSaved(base, settings),
    learn: (niche) => {
      learn({ niche, force: true }).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        raise(base, `style-${niche}`, `Couldn't learn a new ${niche} style: ${message}`);
      });
    },
    setup: { state: setup.state, retry: () => void setup.start() },
  };
}

function listen(deps: ApiDeps, hub: EventHub, infoPath: string): void {
  const server = createServer((request, response) => {
    void respond(request, response, deps, hub);
  });
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const info: DaemonInfo = { port, token: deps.token, pid: process.pid };
    writeFileSync(infoPath, JSON.stringify(info));
    process.stdout.write(`daemon listening on 127.0.0.1:${port}\n`);
  });
}

async function main(): Promise<void> {
  const infoPath = join(dataDir(), DAEMON_INFO_FILE);
  if (await alreadyRunning(infoPath)) {
    return;
  }
  // Clipping runs for hours: below-normal priority (inherited by ffmpeg, yt-dlp and the worker)
  // keeps the PC responsive while it does.
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  // The data folder, and its logs folder for the learner's Claude runs.
  mkdirSync(join(dataDir(), 'logs'), { recursive: true });
  const db = openDb(join(dataDir(), 'snipster.db'));
  const hub = createEventHub();
  // What the background work shares: alerts, events, and web APIs over fetch.
  const base = { db, now: () => new Date(), publish: hub.publish, http: fetch };
  const learn = createLearner({
    ...base,
    run: runProcess,
    jobDir: (job) => jobDirOf(job.url),
    logDir: join(dataDir(), 'logs'),
  });
  // Installed, jobs wait for first-run setup (the worker it builds); developing, it's ready at once.
  const setup = createSetup({
    run: runProcess,
    resources: process.env.SNIPSTER_RESOURCES || null,
    dataDir: dataDir(),
    publish: hub.publish,
    onReady: () => wake(),
  });
  const wake = startJobs(base, () => setup.state().status === 'ready');
  const deps = apiDeps(base, wake, setup, learn);
  keepLoginItem(base, readSettings(db).startAtLogin);
  startLoops(base, wake, learn);
  listen(deps, hub, infoPath);
  void setup.start();
}

await main();
