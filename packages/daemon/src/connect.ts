// Connecting a YouTube channel to a niche (Phase 7, ADR-0008). The daemon listens on a one-off
// loopback address, the app opens Google's sign-in page in your browser, and Google sends the
// code back here. The channel you picked is shown in an alert, so a wrong pick is caught at once.
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import {
  authUrl,
  exchangeCode,
  type Http,
  listChannels,
  myChannel,
  pkce,
  readSecret,
  saveChannel,
} from '@snipster/core';
import { type GoogleClient, GoogleClientSchema } from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';

// Sign-in pages left open longer than this stop listening.
const WAIT_MS = 10 * 60_000;

export type ConnectDeps = Notify & { readonly http: Http };

const PAGE = (message: string) =>
  `<!doctype html><meta charset="utf-8"><title>Snipster</title>
   <body style="font-family:sans-serif;padding:3rem"><h2>${message}</h2>
   <p>You can close this tab and go back to Snipster.</p></body>`;

type Pending = {
  readonly client: GoogleClient;
  readonly niche: string;
  readonly verifier: string;
  readonly redirectUri: string;
};

async function finish(deps: ConnectDeps, pending: Pending, answer: URLSearchParams) {
  const { niche } = pending;
  try {
    const code = answer.get('code');
    if (!code) {
      throw new Error(answer.get('error') ?? 'Google sent no code');
    }
    const tokens = await exchangeCode(deps.http, pending.client, { ...pending, code });
    const channel = await myChannel(deps.http, tokens.accessToken);
    const other = listChannels(deps.db).find(
      (c) => c.channelId === channel.id && c.niche !== niche,
    );
    if (other) {
      raise(
        deps,
        'connect',
        `“${channel.title}” is already connected for ${other.niche}; pick the other channel for ${niche}.`,
      );
      return;
    }
    saveChannel(deps.db, {
      niche,
      channelId: channel.id,
      title: channel.title,
      refreshToken: tokens.refreshToken,
    });
    deps.publish({ type: 'changed', what: 'channels' });
    raise(deps, 'connected', `Connected “${channel.title}” for the ${niche} Shorts.`);
  } catch (error) {
    raise(
      deps,
      'connect',
      `Connecting the ${niche} channel failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

// The sign-in page to open, and a promise that settles once Google answered (for tests).
export async function startConnect(deps: ConnectDeps, niche: string) {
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
        PAGE(ok ? 'Signed in. Snipster is connecting the channel.' : 'Sign-in was cancelled.'),
      );
      clearTimeout(timer);
      server.close();
      await finish(deps, { client, niche, verifier, redirectUri }, answer);
      resolve();
    });
  });
  return { authUrl: authUrl(client, { redirectUri, challenge, state }), done };
}
