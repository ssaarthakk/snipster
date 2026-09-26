// The daemon: the only process that opens the database and runs jobs (ADR-0001).
// Start: `node packages/daemon/src/main.ts` (the app starts it when it is not running).
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { openDb, runChecks, runProcess } from '@snipster/core';
import { DAEMON_INFO_FILE, type DaemonInfo, DaemonInfoSchema } from '@snipster/shared';
import { type ApiDeps, handleRequest } from './api.ts';
import { dataDir, workerDir, ytDlp } from './paths.ts';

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

async function respond(request: IncomingMessage, response: ServerResponse, deps: ApiDeps) {
  try {
    const result = await handleRequest(
      {
        method: request.method ?? 'GET',
        path: new URL(request.url ?? '/', 'http://localhost').pathname,
        authorization: request.headers.authorization,
        body: await readBody(request),
      },
      deps,
    );
    response.writeHead(result.status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(result.body));
  } catch (error) {
    process.stderr.write(`daemon: ${error instanceof Error ? error.stack : String(error)}\n`);
    response.writeHead(500, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: 'internal error, see daemon log' }));
  }
}

async function main(): Promise<void> {
  const infoPath = join(dataDir(), DAEMON_INFO_FILE);
  if (existsSync(infoPath)) {
    const previous = DaemonInfoSchema.safeParse(JSON.parse(readFileSync(infoPath, 'utf8')));
    if (previous.success && (await isRunning(previous.data))) {
      process.stdout.write(`daemon already running (pid ${previous.data.pid})\n`);
      return;
    }
  }
  mkdirSync(dataDir(), { recursive: true });
  const deps: ApiDeps = {
    db: openDb(join(dataDir(), 'snipster.db')),
    token: randomBytes(24).toString('hex'),
    checks: () => runChecks(runProcess, { workerDir, ytDlp }, process.env),
  };
  const server = createServer((request, response) => {
    void respond(request, response, deps);
  });
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const info: DaemonInfo = { port, token: deps.token, pid: process.pid };
    writeFileSync(infoPath, JSON.stringify(info));
    process.stdout.write(`daemon listening on 127.0.0.1:${port}\n`);
  });
}

await main();
