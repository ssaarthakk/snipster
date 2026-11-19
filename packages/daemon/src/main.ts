// The daemon: the only process that opens the database and runs jobs (ADR-0001), one at a time,
// with a live event stream for the app.
// Start: `node packages/daemon/src/main.ts` (the app starts it when it is not running).
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { constants, setPriority } from 'node:os';
import { join } from 'node:path';
import {
  grabFrame,
  jobIdFor,
  listJobs,
  localComfy,
  localZone,
  openDb,
  readSettings,
  runChecks,
  runProcess,
} from '@snipster/core';
import { DAEMON_INFO_FILE, type DaemonInfo, type Settings } from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';
import { type ApiDeps, handleRequest } from './api.ts';
import { youtubeCheck } from './api-channels.ts';
import { startConnect } from './connect.ts';
import { startDriveConnect } from './connect-drive.ts';
import { createEventHub, type EventHub, serveEvents } from './events.ts';
import { createHealer } from './heal.ts';
import { startJobs } from './job-runtime.ts';
import { createLearner } from './learner.ts';
import { stopLive } from './live.ts';
import { syncLoginItem } from './login-item.ts';
import { startLoops } from './loops.ts';
import { dataDir, jobDirOf, jobsDir, workerDir, ytDlp } from './paths.ts';
import { scheduleShort, scheduleWaiting, waitingCount } from './poster.ts';
import { createResearch } from './research.ts';
import { createSetup } from './setup.ts';
import { listNiches } from './style.ts';
import { createVoiceDesigner } from './voice.ts';

// One daemon per PC: Windows lets one process own this pipe and frees it when that process ends,
// however it ends. A health check on daemon.json raced: a second daemon started next to a busy
// one, recovered its running job and transcribed it again on the same GPU.
const LOCK_PIPE = String.raw`\\.\pipe\snipster-daemon`;

function ownLock(): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        resolve(false);
      } else {
        reject(error);
      }
    });
    server.listen(LOCK_PIPE, () => resolve(true));
  });
}

// Workers still running now lost their daemon (it crashed or was ended in Task Manager): they would
// hold the GPU and slow the job this daemon is about to resume. Exit 128 = none were running.
async function stopOrphanWorkers(): Promise<void> {
  if (process.platform === 'win32') {
    await runProcess('taskkill', ['/F', '/T', '/IM', 'snipster-worker.exe']);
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

type Base = Notify & { readonly http: typeof fetch };

function apiDeps(
  base: Base,
  jobs: ReturnType<typeof startJobs>,
  setup: ReturnType<typeof createSetup>,
  learn: ReturnType<typeof createLearner>,
): ApiDeps {
  const tools = { run: runProcess, workerDir, ytDlp, log: () => {} };
  const planning = {
    ...base,
    jobDir: (job: { url: string }) => jobDirOf(job.url),
    tz: localZone(),
  };
  return {
    db: base.db,
    token: randomBytes(24).toString('hex'),
    checks: async () => [
      ...(await runChecks(runProcess, { workerDir, ytDlp }, process.env)),
      youtubeCheck(base.db),
    ],
    niches: listNiches,
    jobFolder: jobIdFor,
    jobsDir,
    grabFrame: (url, atS) => grabFrame(tools, url, atS),
    ...jobs,
    connect: async (niche) => (await startConnect(base, niche)).authUrl,
    connectDrive: async () => (await startDriveConnect(base)).authUrl,
    settingsSaved: (settings) => {
      if (settings.clippingPaused) {
        jobs.pause();
      } else {
        jobs.wake();
      }
      // Live clips paused or turned off: recordings stop now, not at the watcher's next minute.
      if (!settings.live.enabled) {
        stopLive();
      }
      settingsSaved(base, settings);
    },
    learn: (niche) => {
      learn({ niche, force: true }).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        raise(base, `style-${niche}`, `Couldn't learn a new ${niche} style: ${message}`);
      });
    },
    ...createHealer(base, tools),
    research: createResearch(base),
    setup: { state: setup.state, retry: () => void setup.start() },
    waiting: () => waitingCount(planning),
    scheduleWaiting: () => scheduleWaiting(planning),
    scheduleShort: (jobId, nn) => scheduleShort(planning, jobId, nn),
    voice: createVoiceDesigner({
      dataDir: dataDir(),
      ctx: tools,
      comfy: localComfy(),
      busy: () => listJobs(base.db).some((job) => job.status === 'running'),
    }),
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
  if (!(await ownLock())) {
    process.stdout.write('daemon already running\n');
    return;
  }
  await stopOrphanWorkers();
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
    onReady: () => jobs.wake(),
  });
  const jobs = startJobs(base, () => setup.state().status === 'ready');
  const deps = apiDeps(base, jobs, setup, learn);
  keepLoginItem(base, readSettings(db).startAtLogin);
  startLoops(base, jobs.wake, learn);
  listen(deps, hub, join(dataDir(), DAEMON_INFO_FILE));
  void setup.start();
}

await main();
