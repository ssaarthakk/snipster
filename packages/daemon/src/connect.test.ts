import { listAlerts, listChannels, openDb, saveChannel, writeSecret } from '@snipster/core';
import { fakeHttp, jsonFixture } from '@snipster/core/fake-http';
import { describe, expect, it } from 'vitest';
import { startConnect } from './connect.ts';

// Google: the token exchange, then channels.list?mine=true.
const google = () =>
  fakeHttp((request) =>
    request.url.host === 'oauth2.googleapis.com'
      ? jsonFixture('youtube/token.json')
      : jsonFixture('youtube/channels-mine.json'),
  );

function setup() {
  const db = openDb(':memory:');
  writeSecret(db, 'google', { clientId: 'client-1', clientSecret: 'secret-1' });
  const { http } = google();
  return { db, deps: { db, http, now: () => new Date(), publish: () => {} } };
}

// What the browser does after you pick the channel: Google redirects to the loopback address.
async function redirectBack(authUrl: string, query: Record<string, string>) {
  const url = new URL(authUrl);
  const back = new URL(url.searchParams.get('redirect_uri') ?? '');
  const state = url.searchParams.get('state') ?? '';
  for (const [key, value] of Object.entries({ state, ...query })) {
    back.searchParams.set(key, value);
  }
  return fetch(back);
}

describe('startConnect', () => {
  it('connects the channel you signed in with, for the niche', async () => {
    const { db, deps } = setup();
    const { authUrl, done } = await startConnect(deps, 'streamers');
    expect(new URL(authUrl).searchParams.get('redirect_uri')).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/$/,
    );
    const page = await redirectBack(authUrl, { code: 'code-1' });
    expect(page.ok).toBe(true);
    await done;
    expect(listChannels(db)).toEqual([
      expect.objectContaining({
        niche: 'streamers',
        channelId: 'UCtestStreamers0000000000',
        title: 'Peak Stream Moments',
        status: 'connected',
      }),
    ]);
    expect(listAlerts(db)[0]?.message).toContain('Connected “Peak Stream Moments”');
  });

  it('refuses a channel that is already connected for the other niche', async () => {
    const { db, deps } = setup();
    saveChannel(db, {
      niche: 'vtubers',
      channelId: 'UCtestStreamers0000000000',
      title: 'Peak',
      refreshToken: 'r',
    });
    const { authUrl, done } = await startConnect(deps, 'streamers');
    await redirectBack(authUrl, { code: 'code-1' });
    await done;
    expect(listChannels(db).map((c) => c.niche)).toEqual(['vtubers']);
    expect(listAlerts(db)[0]?.message).toContain('already connected for vtubers');
  });

  it('says so when you cancel on Google’s page', async () => {
    const { db, deps } = setup();
    const { authUrl, done } = await startConnect(deps, 'streamers');
    await redirectBack(authUrl, { error: 'access_denied' });
    await done;
    expect(listChannels(db)).toEqual([]);
    expect(listAlerts(db)[0]?.message).toContain('access_denied');
  });

  it('ignores a request that does not carry the sign-in state', async () => {
    const { db, deps } = setup();
    const { authUrl } = await startConnect(deps, 'streamers');
    const back = new URL(new URL(authUrl).searchParams.get('redirect_uri') ?? '');
    back.searchParams.set('code', 'stolen');
    back.searchParams.set('state', 'wrong');
    expect((await fetch(back)).status).toBe(400);
    expect(listChannels(db)).toEqual([]);
  });

  it('needs the Google client file first', async () => {
    const db = openDb(':memory:');
    const deps = { db, http: google().http, now: () => new Date(), publish: () => {} };
    await expect(startConnect(deps, 'streamers')).rejects.toThrow('Google client file');
  });
});
