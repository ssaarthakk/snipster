import { listAlerts, openDb, readSecret, writeSecret } from '@snipster/core';
import { fakeHttp, jsonFixture } from '@snipster/core/fake-http';
import { DriveTokenSchema } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { startDriveConnect } from './connect-drive.ts';

function setup() {
  const db = openDb(':memory:');
  writeSecret(db, 'google', { clientId: 'client-1', clientSecret: 'secret-1' });
  const { http } = fakeHttp(() => jsonFixture('youtube/token.json'));
  return { db, deps: { db, http, now: () => new Date(), publish: () => {} } };
}

// What the browser does after you allow access: Google redirects to the loopback address.
async function redirectBack(authUrl: string, query: Record<string, string>) {
  const url = new URL(authUrl);
  const back = new URL(url.searchParams.get('redirect_uri') ?? '');
  back.searchParams.set('state', url.searchParams.get('state') ?? '');
  for (const [key, value] of Object.entries(query)) {
    back.searchParams.set(key, value);
  }
  return fetch(back);
}

describe('startDriveConnect', () => {
  it('asks only for the files Snipster creates, and saves the Drive sign-in', async () => {
    const { db, deps } = setup();
    const { authUrl, done } = await startDriveConnect(deps);
    expect(new URL(authUrl).searchParams.get('scope')).toBe(
      'https://www.googleapis.com/auth/drive.file',
    );
    await redirectBack(authUrl, { code: 'code-1' });
    await done;
    expect(readSecret(db, 'drive', DriveTokenSchema)).toEqual({ refreshToken: '1//test-refresh' });
    expect(listAlerts(db)[0]?.message).toContain('Connected Google Drive');
  });

  it('saves nothing when you cancel on Google’s page', async () => {
    const { db, deps } = setup();
    const { authUrl, done } = await startDriveConnect(deps);
    await redirectBack(authUrl, { error: 'access_denied' });
    await done;
    expect(readSecret(db, 'drive', DriveTokenSchema)).toBeNull();
    expect(listAlerts(db)[0]?.message).toContain('access_denied');
  });

  it('needs the Google client file first', async () => {
    const db = openDb(':memory:');
    const deps = { db, http: setup().deps.http, now: () => new Date(), publish: () => {} };
    await expect(startDriveConnect(deps)).rejects.toThrow('Google client file');
  });
});
