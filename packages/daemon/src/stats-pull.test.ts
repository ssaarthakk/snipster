import {
  insertJob,
  insertPost,
  listAlerts,
  listPostStats,
  openDb,
  saveChannel,
  updatePost,
  writeSecret,
} from '@snipster/core';
import { fakeHttp, jsonFixture, type Request, reply } from '@snipster/core/fake-http';
import type { DaemonEvent } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { statsTick } from './stats-pull.ts';

const analytics = (r: Request) => r.url.host === 'youtubeanalytics.googleapis.com';

// A fake Google: a fresh access token, and `report` as the Analytics answer.
function google(report = 'analytics-video', status = 200, token = 'token-refreshed') {
  return fakeHttp((r) => {
    if (r.url.host === 'oauth2.googleapis.com') {
      return jsonFixture(`youtube/${token}.json`, token === 'token-refreshed' ? 200 : 400);
    }
    return analytics(r) ? jsonFixture(`youtube/${report}.json`, status) : undefined;
  });
}

// A connected streamers channel and one Short published 2026-10-01 at 12:00 Pacific.
function world(http: ReturnType<typeof google>['http'], now: string) {
  const db = openDb(':memory:');
  writeSecret(db, 'google', { clientId: 'c', clientSecret: 's' });
  saveChannel(db, { niche: 'streamers', channelId: 'UCs', title: 'Peaks', refreshToken: 'r' });
  insertJob(db, { id: 'j1', url: 'https://www.twitch.tv/videos/1', sourceId: null });
  const post = insertPost(db, {
    jobId: 'j1',
    nn: '01',
    niche: 'streamers',
    slotAt: '2026-10-01T19:00:00.000Z',
    title: 'He lost it',
  });
  updatePost(db, post.id, { state: 'published', videoId: 'vid1' });
  const events: DaemonEvent[] = [];
  const deps = { db, http, now: () => new Date(now), publish: (e: DaemonEvent) => events.push(e) };
  return { db, deps, post, events };
}

describe('statsTick', () => {
  it('saves a published Short’s first-week numbers while its week runs', async () => {
    const { http, requests } = google();
    const { db, deps, post, events } = world(http, '2026-10-04T20:00:00Z');
    await statsTick(deps);
    expect(listPostStats(db).get(post.id)).toMatchObject({ views: 15230, final: false });
    expect(requests.find(analytics)?.url.searchParams.get('endDate')).toBe('2026-10-04');
    expect(events).toContainEqual({ type: 'changed', what: 'stats' });
  });

  it('stops asking once the numbers are final', async () => {
    const { http, requests } = google();
    const { db, deps, post } = world(http, '2026-10-11T20:00:00Z');
    await statsTick(deps);
    expect(listPostStats(db).get(post.id)?.final).toBe(true);
    const asked = requests.filter(analytics).length;
    await statsTick(deps);
    expect(requests.filter(analytics)).toHaveLength(asked);
  });

  it('records zeros for a Short YouTube has no numbers for once its week is final', async () => {
    const { http } = google('analytics-empty');
    const { db, deps, post } = world(http, '2026-10-11T20:00:00Z');
    await statsTick(deps);
    expect(listPostStats(db).get(post.id)).toMatchObject({ views: 0, final: true });
  });

  it('skips Shorts that are too new or not public', async () => {
    const { http, requests } = google();
    const { db, deps, post } = world(http, '2026-10-02T20:00:00Z');
    await statsTick(deps);
    updatePost(db, post.id, { state: 'manual' });
    await statsTick({ ...deps, now: () => new Date('2026-10-05T20:00:00Z') });
    expect(requests).toEqual([]);
  });

  it('asks you to reconnect the channel when its login may not read stats', async () => {
    const { http } = google('analytics-forbidden', 403);
    const { db, deps } = world(http, '2026-10-04T20:00:00Z');
    await statsTick(deps);
    expect(listAlerts(db)[0]?.message).toContain('Reconnect the streamers YouTube channel');
  });

  it('asks you to enable the YouTube Analytics API when the project has not', async () => {
    const { http } = google('analytics-disabled', 403);
    const { db, deps } = world(http, '2026-10-04T20:00:00Z');
    await statsTick(deps);
    expect(listAlerts(db)[0]?.message).toContain('Enable the YouTube Analytics API');
  });

  it('does not ask to reconnect when YouTube refuses for another reason, like quota', async () => {
    const { http } = google('quota-exceeded', 403);
    const { db, deps } = world(http, '2026-10-04T20:00:00Z');
    await expect(statsTick(deps)).rejects.toThrow();
    expect(listAlerts(db)).toEqual([]);
  });

  it('still reads the other Shorts when one fails, then reports the failure', async () => {
    const { http } = fakeHttp((r) => {
      if (r.url.host === 'oauth2.googleapis.com') {
        return jsonFixture('youtube/token-refreshed.json');
      }
      const first = r.url.searchParams.get('filters') === 'video==vid1';
      return first ? reply('oops', 500) : jsonFixture('youtube/analytics-video.json');
    });
    const { db, deps } = world(http, '2026-10-04T20:00:00Z');
    const second = insertPost(db, {
      jobId: 'j1',
      nn: '02',
      niche: 'streamers',
      slotAt: '2026-10-01T23:00:00.000Z',
      title: 'Second',
    });
    updatePost(db, second.id, { state: 'published', videoId: 'vid2' });
    await expect(statsTick(deps)).rejects.toThrow();
    expect(listPostStats(db).get(second.id)?.views).toBe(15230);
  });

  it('raises the reconnect alert when Google no longer accepts the channel’s login', async () => {
    const { http } = google('analytics-video', 200, 'invalid-grant');
    const { db, deps } = world(http, '2026-10-04T20:00:00Z');
    await statsTick(deps);
    expect(listAlerts(db)[0]?.message).toContain('Reconnect the streamers YouTube channel');
  });
});
