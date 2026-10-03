import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AuthExpiredError } from '../errors.ts';
import { fakeHttp, jsonFixture } from '../fake-http.ts';
import { accessToken, authUrl, exchangeCode, pkce } from './oauth.ts';

const client = { clientId: 'client-1.apps.googleusercontent.com', clientSecret: 'secret-1' };
const redirectUri = 'http://127.0.0.1:53682/';

describe('pkce', () => {
  it('pairs a random verifier with its SHA-256 challenge', () => {
    const { verifier, challenge } = pkce();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(pkce().verifier).not.toBe(verifier);
  });
});

describe('authUrl', () => {
  it('asks for upload and read access, offline, with the PKCE challenge', () => {
    const url = new URL(authUrl(client, { redirectUri, challenge: 'abc', state: 'st' }));
    expect(url.origin).toBe('https://accounts.google.com');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: client.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope:
        'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
      access_type: 'offline',
      prompt: 'consent select_account',
      code_challenge: 'abc',
      code_challenge_method: 'S256',
      state: 'st',
    });
  });
});

describe('exchangeCode', () => {
  it('trades the code and verifier for a refresh token', async () => {
    const { http, requests } = fakeHttp(() => jsonFixture('youtube/token.json'));
    const tokens = await exchangeCode(http, client, { code: 'code-1', verifier: 'v', redirectUri });
    expect(tokens).toEqual({ accessToken: 'ya29.test-access', refreshToken: '1//test-refresh' });
    const form = new URLSearchParams(requests[0]?.body);
    expect(Object.fromEntries(form)).toMatchObject({
      grant_type: 'authorization_code',
      code: 'code-1',
      code_verifier: 'v',
      client_secret: 'secret-1',
    });
  });
});

describe('accessToken', () => {
  it('gets a fresh access token from the refresh token', async () => {
    const { http } = fakeHttp(() => jsonFixture('youtube/token-refreshed.json'));
    expect(await accessToken(http, client, '1//test-refresh')).toBe('ya29.test-refreshed');
  });

  it('says the login expired when Google answers invalid_grant', async () => {
    const { http } = fakeHttp(() => jsonFixture('youtube/invalid-grant.json', 400));
    await expect(accessToken(http, client, 'revoked')).rejects.toThrow(AuthExpiredError);
  });
});
