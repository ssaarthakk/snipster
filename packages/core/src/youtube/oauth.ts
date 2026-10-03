// Google sign-in for a desktop app (ADR-0008): the browser opens Google's consent page, Google sends
// the code back to a loopback address on this PC, and PKCE proves the code came from this app.
// The refresh token it returns is bound to the channel you picked in the account chooser.
import { createHash, randomBytes } from 'node:crypto';
import type { GoogleClient } from '@snipster/shared';
import { z } from 'zod';
import { AuthExpiredError, YouTubeError } from '../errors.ts';
import type { Http } from '../http.ts';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
// Upload Shorts, and read the channel (which channel signed in, its uploads, video states).
const SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
];

export function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(48).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

type AuthRequest = {
  readonly redirectUri: string;
  readonly challenge: string;
  readonly state: string;
};

export function authUrl(client: GoogleClient, request: AuthRequest): string {
  const params = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: request.redirectUri,
    response_type: 'code',
    scope: SCOPES.join(' '),
    // A refresh token every time, and always the account chooser (to pick the Brand Account).
    access_type: 'offline',
    prompt: 'consent select_account',
    code_challenge: request.challenge,
    code_challenge_method: 'S256',
    state: request.state,
  });
  return `${AUTH_URL}?${params}`;
}

const TokenSchema = z.object({ access_token: z.string(), refresh_token: z.string().optional() });

async function tokenRequest(http: Http, form: Record<string, string>) {
  return http(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
}

type Exchange = { readonly code: string; readonly verifier: string; readonly redirectUri: string };

export async function exchangeCode(http: Http, client: GoogleClient, exchange: Exchange) {
  const response = await tokenRequest(http, {
    grant_type: 'authorization_code',
    code: exchange.code,
    code_verifier: exchange.verifier,
    redirect_uri: exchange.redirectUri,
    client_id: client.clientId,
    client_secret: client.clientSecret,
  });
  if (!response.ok) {
    throw new YouTubeError(
      `Google sign-in failed (HTTP ${response.status}): ${await response.text()}`,
    );
  }
  const tokens = TokenSchema.parse(await response.json());
  if (!tokens.refresh_token) {
    throw new YouTubeError('Google sent no refresh token. Connect the channel again.');
  }
  return { accessToken: tokens.access_token, refreshToken: tokens.refresh_token };
}

// A fresh access token (valid about an hour) from the channel's saved refresh token.
export async function accessToken(http: Http, client: GoogleClient, refreshToken: string) {
  const response = await tokenRequest(http, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: client.clientId,
    client_secret: client.clientSecret,
  });
  const text = await response.text();
  if (!response.ok) {
    // Revoked, expired (Testing mode: 7 days) or the password changed.
    if (text.includes('invalid_grant')) {
      throw new AuthExpiredError('Google no longer accepts this channel’s login');
    }
    throw new YouTubeError(`Google token refresh failed (HTTP ${response.status}): ${text}`);
  }
  return TokenSchema.parse(JSON.parse(text)).access_token;
}
