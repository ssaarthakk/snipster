import {
  jobForUrl,
  listAlerts,
  listJobs,
  nextPendingJob,
  type openDb,
  saveChannel,
  saveSource,
  sourceExternalId,
  writeSecret,
} from '@snipster/core';
import { fakeHttp, reply } from '@snipster/core/fake-http';
import { describe, expect, it } from 'vitest';
import { discoveryTick } from './discovery.ts';
import { clippedBefore, routes, setup } from './discovery-test-kit.ts';

describe('discoveryTick', () => {
  it('queues each new finished VOD once, as a job that waits for the nightly window', async () => {
    const { db, deps, woken, twitch } = setup();
    await discoveryTick(deps);
    await discoveryTick(deps);
    // The live stream's VOD and the 12-minute one are skipped.
    expect(listJobs(db).map((j) => j.url)).toEqual(['https://www.twitch.tv/videos/2882100152']);
    expect(jobForUrl(db, 'https://www.twitch.tv/videos/2882100152')?.sourceId).toBe(twitch.id);
    expect(nextPendingJob(db, { allowAuto: false })).toBeNull();
    expect(sourceExternalId(db, twitch.id)).toBe('71092938');
    expect(woken).toEqual(['wake']);
  });

  it('does nothing while autonomous mode is off', async () => {
    const { db, deps, requests } = setup({ autonomous: false });
    await discoveryTick(deps);
    expect(listJobs(db)).toEqual([]);
    expect(requests).toEqual([]);
  });

  it('never checks a source that is not allowed', async () => {
    const { db, deps, requests } = setup({ allowed: false });
    await discoveryTick(deps);
    expect(listJobs(db)).toEqual([]);
    expect(requests).toEqual([]);
  });

  it('asks for the Twitch app when it is missing', async () => {
    const { db, deps } = setup({ twitchApp: false });
    await discoveryTick(deps);
    expect(listAlerts(db)[0]?.message).toContain('Twitch app');
  });

  it('finds finished YouTube streams with a connected channel’s login', async () => {
    const { db, deps } = setup();
    writeSecret(db, 'google', { clientId: 'c', clientSecret: 's' });
    saveChannel(db, { niche: 'vtubers', channelId: 'UCmine', title: 'Mine', refreshToken: 'r' });
    const source = saveSource(db, {
      name: 'Calli',
      channelUrl: 'https://www.youtube.com/@x',
      niche: 'vtubers',
      allowed: true,
      post: true,
      cam: null,
    });
    await discoveryTick(deps);
    expect(jobForUrl(db, 'https://www.youtube.com/watch?v=finished001')?.sourceId).toBe(source.id);
    expect(sourceExternalId(db, source.id)).toBe('UCtestStreamers0000000000');
  });

  it('queues a finished Kick VOD with no app or login', async () => {
    const { db, deps } = setup({ twitchApp: false });
    const kick = saveSource(db, {
      name: 'Streamer',
      channelUrl: 'https://kick.com/streamer',
      niche: 'streamers',
      allowed: true,
      post: true,
      cam: null,
    });
    await discoveryTick({ ...deps, now: () => new Date('2026-11-12T12:00:00Z') });
    const url = 'https://kick.com/streamer/videos/903f5775-8dd3-47b2-bcfb-d2d018e677d7';
    expect(listJobs(db).map((j) => j.url)).toEqual([url]);
    expect(jobForUrl(db, url)?.sourceId).toBe(kick.id);
  });

  it('asks you to connect a YouTube channel before it can read YouTube sources', async () => {
    const { db, deps } = setup();
    saveSource(db, {
      name: 'Calli',
      channelUrl: 'https://www.youtube.com/@x',
      niche: 'vtubers',
      allowed: true,
      post: true,
      cam: null,
    });
    await discoveryTick(deps);
    expect(listAlerts(db).some((a) => a.message.includes('Connect a YouTube channel'))).toBe(true);
  });

  const addYouTube = (db: ReturnType<typeof openDb>) => {
    writeSecret(db, 'google', { clientId: 'c', clientSecret: 's' });
    saveChannel(db, { niche: 'vtubers', channelId: 'UCmine', title: 'Mine', refreshToken: 'r' });
    saveSource(db, {
      name: 'Calli',
      channelUrl: 'https://www.youtube.com/@x',
      niche: 'vtubers',
      allowed: true,
      post: true,
      cam: null,
    });
  };

  it('queues the nightly number for each channel, so both channels get a stream', async () => {
    const { db, deps } = setup({ perNight: 1 });
    addYouTube(db);
    await discoveryTick(deps);
    expect(
      listJobs(db)
        .map((j) => j.url)
        .sort(),
    ).toEqual([
      'https://www.twitch.tv/videos/2882100152',
      'https://www.youtube.com/watch?v=finished001',
    ]);
  });

  it('looks up followers only for creators never clipped', async () => {
    const { db, deps, requests, twitch } = setup();
    clippedBefore(db, twitch.id, 4000);
    await discoveryTick(deps);
    expect(requests.some((r) => r.url.pathname.endsWith('/followers'))).toBe(false);
  });

  it('checks only the channels that still have room tonight', async () => {
    const { db, deps, requests } = setup({ perNight: 1 });
    await discoveryTick(deps);
    addYouTube(db);
    const before = requests.length;
    await discoveryTick(deps);
    expect(requests.slice(before).some((r) => r.url.host.endsWith('twitch.tv'))).toBe(false);
    expect(jobForUrl(db, 'https://www.youtube.com/watch?v=finished001')).not.toBeNull();
  });

  it('checks nothing while the queue already holds a night of found streams', async () => {
    const { db, deps, requests } = setup({ perNight: 1 });
    await discoveryTick(deps);
    const before = requests.length;
    await discoveryTick(deps);
    expect(requests.length).toBe(before);
    expect(listJobs(db)).toHaveLength(1);
  });

  it('queues nothing while the nightly window is open, so a night never grows', async () => {
    const { db, deps } = setup();
    await discoveryTick({ ...deps, now: () => new Date('2026-10-03T02:00:00Z') });
    expect(listJobs(db)).toEqual([]);
  });

  it('raises one alert naming every source it could not read', async () => {
    const { db, deps } = setup();
    writeSecret(db, 'google', { clientId: 'c', clientSecret: 's' });
    saveChannel(db, { niche: 'vtubers', channelId: 'UCmine', title: 'Mine', refreshToken: 'r' });
    for (const name of ['Calli', 'Kiara']) {
      const channelUrl = `https://www.youtube.com/channel/UC${name}`;
      saveSource(db, { name, channelUrl, niche: 'vtubers', allowed: true, post: true, cam: null });
    }
    // YouTube's feeds and API both fail; Twitch still answers.
    const { http } = fakeHttp((r) => {
      if (r.url.pathname.startsWith('/feeds/') || r.url.pathname.endsWith('/playlistItems')) {
        return reply('', 500);
      }
      return routes.find(([matches]) => matches(r))?.[1]();
    });
    await discoveryTick({ ...deps, http });
    const alerts = listAlerts(db).filter((a) => a.kind === 'discovery');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.message).toMatch(/Couldn't check 2 sources.*Calli.*Kiara/);
    expect(listJobs(db).map((j) => j.url)).toEqual(['https://www.twitch.tv/videos/2882100152']);
  });

  it('never checks an "Other" source, which has no channel', async () => {
    const { db, deps, requests, twitch } = setup();
    saveSource(db, { ...twitch, channelUrl: null });
    await discoveryTick(deps);
    expect(requests).toEqual([]);
    expect(listJobs(db)).toEqual([]);
  });
});
