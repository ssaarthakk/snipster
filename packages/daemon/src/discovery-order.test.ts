import { jobForUrl, listAlerts, listJobs, type openDb } from '@snipster/core';
import { fakeHttp, reply } from '@snipster/core/fake-http';
import { describe, expect, it } from 'vitest';
import { discoveryTick } from './discovery.ts';
import { addPeanut, clippedBefore, type Options, routes, setup } from './discovery-test-kit.ts';

describe('discoveryTick order', () => {
  it('tries the most-followed creator first among those never clipped', async () => {
    const { db, deps } = setup({ perNight: 1 });
    addPeanut(db);
    await discoveryTick(deps);
    // xQc (12.6M followers) over the fresher stream of a 1.2M channel.
    expect(listJobs(db).map((j) => j.url)).toEqual(['https://www.twitch.tv/videos/2882100152']);
  });

  it('queues the creator whose Shorts got more views over a fresher stream', async () => {
    const { db, deps, twitch } = setup({ perNight: 1 });
    const peanut = addPeanut(db);
    clippedBefore(db, twitch.id, 4000);
    clippedBefore(db, peanut.id, 700);
    await discoveryTick(deps);
    expect(jobForUrl(db, 'https://www.twitch.tv/videos/2882100152')).not.toBeNull();
    expect(jobForUrl(db, 'https://www.youtube.com/watch?v=finished001')).toBeNull();
  });

  // Peanut's Shorts did better, so without a focus game its stream goes first.
  const peanutAhead = (options: Options) => {
    const setUp = setup({ perNight: 1, ...options });
    clippedBefore(setUp.db, setUp.twitch.id, 700);
    clippedBefore(setUp.db, addPeanut(setUp.db).id, 4000);
    return setUp;
  };
  const XQC_VOD = 'https://www.twitch.tv/videos/2882100152';
  const PEANUT_STREAM = 'https://www.youtube.com/watch?v=finished001';
  // The one stream queued tonight (the earlier jobs aren't streams found by discovery).
  const queued = (db: ReturnType<typeof openDb>) =>
    [XQC_VOD, PEANUT_STREAM].filter((url) => jobForUrl(db, url));

  it('queues a stream whose title names the focus game before a better creator’s', async () => {
    const { db, deps, requests } = peanutAhead({ focus: { titleWords: ['gta'] } });
    await discoveryTick(deps);
    expect(queued(db)).toEqual([XQC_VOD]);
    expect(requests.some((r) => r.url.pathname.endsWith('/clips'))).toBe(false);
  });

  it('queues only focus streams when the channel is set to the focus game only', async () => {
    const focus = { titleWords: ['gta'], only: true };
    const { db, deps } = peanutAhead({ focus, perNight: 3 });
    await discoveryTick(deps);
    expect(queued(db)).toEqual([XQC_VOD]);
  });

  it('ignores "only" while no focus game is set', async () => {
    const { db, deps } = peanutAhead({ focus: { only: true } });
    await discoveryTick(deps);
    expect(queued(db)).toEqual([PEANUT_STREAM]);
  });

  it('queues a VOD chat clipped in the focus game before a better creator’s', async () => {
    const focus = { twitchName: 'Grand Theft Auto VI' };
    const { db, deps, requests } = peanutAhead({ focus });
    await discoveryTick(deps);
    expect(queued(db)).toEqual([XQC_VOD]);
    expect(requests.filter((r) => r.url.pathname.endsWith('/games'))).toHaveLength(1);
  });

  it('reads no clips and keeps the usual order without a focus game', async () => {
    const { db, deps, requests } = peanutAhead({});
    await discoveryTick(deps);
    expect(queued(db)).toEqual([PEANUT_STREAM]);
    expect(requests.some((r) => r.url.pathname.endsWith('/clips'))).toBe(false);
  });

  it('says so when Twitch has no game by the focus name', async () => {
    const { db, deps } = setup({ focus: { twitchName: 'GTA6' } });
    const { http } = fakeHttp((r) =>
      r.url.pathname.endsWith('/games')
        ? reply(JSON.stringify({ data: [] }))
        : routes.find(([matches]) => matches(r))?.[1](),
    );
    await discoveryTick({ ...deps, http });
    expect(listAlerts(db).some((a) => a.message.includes('no game named "GTA6"'))).toBe(true);
    expect(listJobs(db).map((j) => j.url)).toEqual([XQC_VOD]);
  });
});
