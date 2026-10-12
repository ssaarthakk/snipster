// Temporary (marketing samples via Drive): remove with the rest of the Drive delivery, see
// docs/plans/2026-10-11-marketing-drive-samples.md "Removing Drive later".
// Connecting your Google Drive, where approved marketing Shorts are uploaded. A copy of the
// channel sign-in in connect.ts with a Drive ending (save the refresh token), kept separate so the
// YouTube sign-in stays untouched.
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { driveAuthUrl, exchangeCode, pkce, readSecret, writeSecret } from '@snipster/core';
import { type GoogleClient, GoogleClientSchema } from '@snipster/shared';
import { raise } from './alerts.ts';
import type { ConnectDeps } from './connect.ts';

// Sign-in pages left open longer than this stop listening.
const WAIT_MS = 10 * 60_000;

const PAGE = (message: string) =>
  `<!doctype html><meta charset="utf-8"><title>Snipster</title>
   <body style="font-family:sans-serif;padding:3rem"><h2>${message}</h2>
   <p>You can close this tab and go back to Snipster.</p></body>`;

type Pending = {
  readonly client: GoogleClient;
  readonly verifier: string;
  readonly redirectUri: string;
};

async function finish(deps: ConnectDeps, pending: Pending, answer: URLSearchParams) {
  try {
    const code = answer.get('code');
    if (!code) {
      throw new Error(answer.get('error') ?? 'Google sent no code');
    }
    const tokens = await exchangeCode(deps.http, pending.client, { ...pending, code });
    writeSecret(deps.db, 'drive', { refreshToken: tokens.refreshToken });
    deps.publish({ type: 'changed', what: 'channels' });
    raise(deps, 'connected', 'Connected Google Drive for marketing samples.');
  } catch (error) {
    raise(
      deps,
      'connect',
      `Connecting Google Drive failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

// The sign-in page to open, and a promise that settles once Google answered (for tests).
export async function startDriveConnect(deps: ConnectDeps) {
  const client = readSecret(deps.db, 'google', GoogleClientSchema);
  if (!client) {
    throw new Error('Add the Google client file first (Channels screen).');
  }
  const { verifier, challenge } = pkce();
  const state = randomBytes(16).toString('hex');
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  const redirectUri = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/`;
  const timer = setTimeout(() => server.close(), WAIT_MS);
  timer.unref();
  const done = new Promise<void>((resolve) => {
    server.on('request', async (request, response) => {
      const answer = new URL(request.url ?? '/', redirectUri).searchParams;
      if (answer.get('state') !== state) {
        response.writeHead(400).end('Unexpected request');
        return;
      }
      const ok = answer.has('code');
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(
        PAGE(ok ? 'Signed in. Snipster is connecting your Drive.' : 'Sign-in was cancelled.'),
      );
      clearTimeout(timer);
      server.close();
      await finish(deps, { client, verifier, redirectUri }, answer);
      resolve();
    });
  });
  return { authUrl: driveAuthUrl(client, { redirectUri, challenge, state }), done };
}
