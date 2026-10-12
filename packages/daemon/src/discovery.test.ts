import {
  jobForUrl,
  listAlerts,
  listJobs,
  nextPendingJob,
  openDb,
  saveChannel,
  saveSource,
  sourceExternalId,
  writeSecret,
  writeSettings,
} from '@snipster/core';
import { fakeHttp, fixture, jsonFixture, type Request, reply } from '@snipster/core/fake-http';
import { DEFAULT_SETTINGS } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { discoveryTick } from './discovery.ts';

// Twitch (token, users, videos, streams) and YouTube (token, feed, channels, videos).
const routes: [(r: Request) => boolean, () => Response][] = [
  [(r) => r.url.host === 'id.twitch.tv', () => jsonFixture('twitch/token.json')],
  [(r) => r.url.pathname.endsWith('/helix/users'), () => jsonFixture('twitch/users.json')],
  [(r) => r.url.pathname.endsWith('/helix/videos'), () => jsonFixture('twitch/videos.json')],
  [(r) => r.url.pathname.endsWith('/helix/streams'), () => jsonFixture('twitch/streams-live.json')],
  [
    (r) => r.url.host === 'oauth2.googleapis.com',
    () => jsonFixture('youtube/token-refreshed.json'),
  ],
  [(r) => r.url.pathname.startsWith('/feeds/'), () => reply(fixture('feeds/youtube-channel.xml'))],
  [(r) => r.url.pathname.endsWith('/channels'), () => jsonFixture('youtube/channels-mine.json')],
  [(r) => r.url.pathname.endsWith('/videos'), () => jsonFixture('youtube/videos-discovery.json')],
];

// 2026-10-03 12:00: the 3-day lookback reaches back to 2026-09-30 12:00.
type Options = { autonomous?: boolean; allowed?: boolean; twitchApp?: boolean; perNight?: number };

function setup(options: Options = {}) {
  const db = openDb(':memory:');
  writeSettings(db, {
    ...DEFAULT_SETTINGS,
    autonomy: {
      ...DEFAULT_SETTINGS.autonomy,
      enabled: options.autonomous ?? true,
      jobsPerNight: options.perNight ?? 3,
    },
  });
  if (options.twitchApp ?? true) {
    writeSecret(db, 'twitch', { clientId: 'cid', clientSecret: 'cs' });
  }
  const { http, requests } = fakeHttp((r) => routes.find(([matches]) => matches(r))?.[1]());
  const woken: string[] = [];
  const deps = {
    db,
    http,
    now: () => new Date('2026-10-03T12:00:00Z'),
    tz: 'UTC',
    publish: () => {},
    wake: () => woken.push('wake'),
  };
  const twitch = saveSource(db, {
    name: 'xQc',
    channelUrl: 'https://www.twitch.tv/xqc',
    niche: 'streamers',
    allowed: options.allowed ?? true,
    post: true,
    cam: null,
  });
  return { db, deps, requests, woken, twitch };
}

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

  it('queues the newest stream of each creator first within a channel', async () => {
    const { db, deps } = setup({ perNight: 1 });
    writeSecret(db, 'google', { clientId: 'c', clientSecret: 's' });
    saveChannel(db, { niche: 'vtubers', channelId: 'UCmine', title: 'Mine', refreshToken: 'r' });
    saveSource(db, {
      name: 'xQc on YouTube',
      channelUrl: 'https://www.youtube.com/@y',
      niche: 'streamers',
      allowed: true,
      post: true,
      cam: null,
    });
    await discoveryTick(deps);
    // The YouTube stream (2026-10-02) is newer than xQc's Twitch one (2026-10-01).
    expect(listJobs(db).map((j) => j.url)).toEqual(['https://www.youtube.com/watch?v=finished001']);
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
