import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  insertJob,
  listAlerts,
  listChannels,
  listPosts,
  openDb,
  quotaUsed,
  saveChannel,
  saveSource,
  setDecision,
  setJobStatus,
  updatePost,
  writeSecret,
  writeSettings,
} from '@snipster/core';
import { fakeHttp, jsonFixture, type Request, reply } from '@snipster/core/fake-http';
import { type DaemonEvent, DEFAULT_SETTINGS } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type PosterDeps, postingTick } from './poster.ts';

let root = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'snipster-poster-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const SESSION = 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=s1';

type Overrides = { token?: () => Response; videos?: string; upload?: () => Response };

// A fake YouTube: the first route matching a request answers it; `videos` is what videos.list says
// about an upload.
function youtube(overrides: Overrides) {
  const routes: [(r: Request) => boolean, () => Response][] = [
    [
      (r) => r.url.host === 'oauth2.googleapis.com',
      () => overrides.token?.() ?? jsonFixture('youtube/token-refreshed.json'),
    ],
    [
      (r) => r.method === 'POST' && r.url.pathname.startsWith('/upload/'),
      () => overrides.upload?.() ?? reply('', 200, { location: SESSION }),
    ],
    [(r) => r.method === 'PUT', () => jsonFixture('youtube/upload-done.json', 201)],
    [(r) => r.url.pathname.endsWith('/channels'), () => jsonFixture('youtube/channels-mine.json')],
    [
      (r) => r.url.pathname.endsWith('/playlistItems'),
      () => jsonFixture('youtube/playlist-items.json'),
    ],
    [
      (r) => r.url.pathname.endsWith('/videos'),
      () => jsonFixture(`youtube/${overrides.videos ?? 'video-scheduled'}.json`),
    ],
    [(r) => r.url.host === 'www.youtube.com', () => reply('', 200)],
  ];
  return fakeHttp((request) => routes.find(([matches]) => matches(request))?.[1]());
}

// 2026-10-03 09:00 UTC; slots in UTC: 12:00 and 19:00.
const NOW = new Date('2026-10-03T09:00:00Z');

// A database with an allowed streamers source, its connected channel, the Google client, and one
// finished job whose Shorts 01 and 02 passed the gate (03 was held).
async function world(http = youtube({}).http, now = NOW) {
  const db = openDb(':memory:');
  const source = saveSource(db, {
    name: 'xQc',
    channelUrl: 'https://www.twitch.tv/xqc',
    niche: 'streamers',
    allowed: true,
    cam: null,
  });
  insertJob(db, { id: 'j1', url: 'https://www.twitch.tv/videos/1', sourceId: source.id });
  setJobStatus(db, 'j1', 'done');
  saveChannel(db, {
    niche: 'streamers',
    channelId: 'UCtestStreamers0000000000',
    title: 'Peak',
    refreshToken: 'r',
  });
  writeSecret(db, 'google', { clientId: 'c', clientSecret: 's' });
  writeSettings(db, {
    ...DEFAULT_SETTINGS,
    posting: { slots: ['12:00', '19:00'], paused: false, uploadEarly: false },
  });
  const dir = join(root, 'j1');
  await mkdir(join(dir, 'shorts'), { recursive: true });
  const entry = (nn: string, verdict: string) => ({
    nn,
    candidateId: `c${nn}`,
    error: null,
    title: `Short ${nn}`,
    judge: { failures: [], summary: 's', verdict },
  });
  await writeFile(
    join(dir, 'shorts', 'judged.json'),
    JSON.stringify({ shorts: [entry('01', 'post'), entry('02', 'post'), entry('03', 'hold')] }),
  );
  for (const [i, nn] of ['01', '02', '03'].entries()) {
    const edl = {
      source: { width: 1920, height: 1080 },
      inputs: [{ srcStart: i * 100, srcEnd: i * 100 + 30 }],
      pieces: [],
      captions: [],
      hookText: null,
      durationS: 30,
      thumbnailS: 1,
      meta: { title: `Short ${nn}`, description: 'd', hashtags: ['#shorts'] },
    };
    await writeFile(join(dir, 'shorts', `${nn}.edl.json`), JSON.stringify(edl));
    await writeFile(join(dir, 'shorts', `${nn}.mp4`), Buffer.alloc(100, 1));
  }
  await writeFile(
    join(dir, 'metadata.json'),
    JSON.stringify({ title: 'GTA', description: '', channel: 'xQc', uploadDate: '20261002' }),
  );
  const events: DaemonEvent[] = [];
  const deps: PosterDeps = {
    db,
    http,
    jobDir: () => dir,
    now: () => now,
    tz: 'UTC',
    wait: async () => {},
    publish: (event) => events.push(event),
  };
  return { deps, db, events, source };
}

const states = (db: PosterDeps['db']) => listPosts(db).map((p) => [p.nn, p.slotAt, p.state]);

describe('postingTick', () => {
  it('schedules gate-passed Shorts and uploads the ones due within a day, privately with a publish time', async () => {
    const { http, requests } = youtube({});
    const { deps, db } = await world(http);
    await postingTick(deps);
    expect(states(db)).toEqual([
      ['01', '2026-10-03T12:00:00.000Z', 'uploaded'],
      ['02', '2026-10-03T19:00:00.000Z', 'uploaded'],
    ]);
    const start = requests.find((r) => r.method === 'POST' && r.url.pathname.startsWith('/upload'));
    const resource = JSON.parse(start?.body ?? '{}');
    expect(resource.status).toMatchObject({
      privacyStatus: 'private',
      publishAt: '2026-10-03T12:00:00.000Z',
    });
    expect(resource.snippet.description.startsWith('Credit: xQc — GTA')).toBe(true);
    expect(quotaUsed(db, '2026-10-03').uploads).toBe(2);
  });

  it('schedules and uploads everything at once when asked to, each public at its own slot', async () => {
    const { http } = youtube({});
    const { deps, db } = await world(http);
    const posting = { slots: ['12:00'], paused: false, uploadEarly: true };
    writeSettings(db, { ...DEFAULT_SETTINGS, posting });
    await postingTick(deps);
    expect(states(db)).toEqual([
      ['01', '2026-10-03T12:00:00.000Z', 'uploaded'],
      // Normally planned and uploaded only a day ahead.
      ['02', '2026-10-04T12:00:00.000Z', 'uploaded'],
    ]);
  });

  it('uploads nothing while posting is paused', async () => {
    const { deps, db } = await world();
    writeSettings(db, {
      ...DEFAULT_SETTINGS,
      posting: { slots: ['12:00'], paused: true, uploadEarly: false },
    });
    await postingTick(deps);
    expect(listPosts(db)).toEqual([]);
  });

  it('never posts a Short you rejected, or one from a source that is no longer allowed', async () => {
    const { deps, db, source } = await world();
    setDecision(db, { jobId: 'j1', nn: '01', decision: 'rejected' });
    await postingTick(deps);
    expect(listPosts(db).map((p) => p.nn)).toEqual(['02']);
    saveSource(db, { ...source, allowed: false });
    updatePost(db, listPosts(db)[0]?.id ?? '', { state: 'scheduled' });
    await postingTick(deps);
    expect(listPosts(db)[0]?.state).toBe('cancelled');
  });

  it('pauses a channel whose Google login expired and asks you to reconnect it', async () => {
    const http = youtube({ token: () => jsonFixture('youtube/invalid-grant.json', 400) }).http;
    const { deps, db, events } = await world(http);
    await postingTick(deps);
    expect(listChannels(db)[0]?.status).toBe('needs_reconnect');
    expect(listPosts(db).every((p) => p.state === 'scheduled')).toBe(true);
    expect(listAlerts(db)[0]?.message).toContain('Reconnect');
    expect(events.some((e) => e.type === 'alert')).toBe(true);
  });

  it('finds an upload whose answer was lost by its ref instead of uploading it again', async () => {
    const { http, requests } = youtube({});
    const { deps, db } = await world(http, new Date('2026-10-03T13:00:00Z'));
    await postingTick(deps);
    const [post] = listPosts(db);
    // As if the last upload of this post reached YouTube but its answer never came back.
    db.prepare(
      'UPDATE posts SET ref = ?, state = ?, video_id = NULL, attempts = 1 WHERE id = ?',
    ).run('sn-1a2b3c4d', 'scheduled', post?.id ?? '');
    const before = requests.filter((r) => r.method === 'PUT').length;
    await postingTick(deps);
    expect(listPosts(db)[0]?.videoId).toBe('lostVideo01');
    expect(requests.filter((r) => r.method === 'PUT').length).toBe(before);
  });

  it('stops uploading for the day when the quota is used up', async () => {
    const http = youtube({ upload: () => jsonFixture('youtube/quota-exceeded.json', 403) }).http;
    const { deps, db } = await world(http);
    await postingTick(deps);
    expect(listPosts(db).every((p) => p.state === 'scheduled')).toBe(true);
    expect(quotaUsed(db, '2026-10-03').uploads).toBeGreaterThanOrEqual(100);
    expect(listAlerts(db).some((a) => a.kind === 'quota')).toBe(true);
  });

  it('marks a published Short and records whether YouTube shows it as a Short', async () => {
    const { deps, db } = await world(youtube({ videos: 'video-published' }).http);
    await postingTick(deps);
    await postingTick(deps);
    expect(listPosts(db).map((p) => [p.state, p.isShort])).toEqual([
      ['published', true],
      ['published', true],
    ]);
  });

  it('asks you to publish in Studio when YouTube kept the upload private (no API audit yet)', async () => {
    const { deps, db } = await world(youtube({ videos: 'video-locked-private' }).http);
    await postingTick(deps);
    await postingTick(deps);
    expect(listPosts(db)[0]?.state).toBe('manual');
    expect(listAlerts(db).some((a) => a.message.includes('YouTube Studio'))).toBe(true);
  });

  it('marks a Short YouTube rejected as failed, with the reason', async () => {
    const { deps, db } = await world(youtube({ videos: 'video-rejected' }).http);
    await postingTick(deps);
    await postingTick(deps);
    expect(listPosts(db)[0]).toMatchObject({
      state: 'failed',
      error: expect.stringContaining('duplicate'),
    });
  });

  it('moves a post whose slot passed before it was uploaded to the next free slot', async () => {
    const offline = youtube({ token: () => reply('offline', 503) }).http;
    const { deps, db } = await world(offline);
    await postingTick(deps);
    const later = { ...deps, now: () => new Date('2026-10-03T12:30:00Z') };
    await postingTick(later);
    expect(states(db).map(([nn, slot]) => [nn, slot])).toEqual([
      ['02', '2026-10-03T19:00:00.000Z'],
      ['01', '2026-10-04T12:00:00.000Z'],
    ]);
  });
});

describe('postingTick, when things change mid-run', () => {
  // A YouTube whose first upload takes "a while": `during` runs while it is in flight.
  function slowYoutube(during: () => void) {
    let first = true;
    const { http, requests } = youtube({});
    const slow: typeof http = async (url, init) => {
      if (init?.method === 'PUT' && first) {
        first = false;
        during();
      }
      return http(url, init);
    };
    return { http: slow, requests };
  }

  it('does not upload a post you cancelled while another was uploading', async () => {
    let db: PosterDeps['db'] | undefined;
    const { http, requests } = slowYoutube(() => {
      const second = listPosts(db as PosterDeps['db'])[1];
      updatePost(db as PosterDeps['db'], second?.id ?? '', { state: 'cancelled' });
    });
    const made = await world(http);
    db = made.db;
    await postingTick(made.deps);
    expect(listPosts(made.db).map((p) => p.state)).toEqual(['uploaded', 'cancelled']);
    expect(requests.filter((r) => r.method === 'PUT')).toHaveLength(1);
  });

  it('stops uploading when you pause posting or disallow the source mid-run', async () => {
    let made: Awaited<ReturnType<typeof world>> | undefined;
    const { http, requests } = slowYoutube(() => {
      if (made) {
        saveSource(made.db, { ...made.source, allowed: false });
      }
    });
    made = await world(http);
    await postingTick(made.deps);
    expect(requests.filter((r) => r.method === 'PUT')).toHaveLength(1);
    expect(listPosts(made.db)[1]?.state).toBe('cancelled');
  });

  it('never uploads a post whose slot has passed when no slot is free to move it to', async () => {
    const offline = youtube({ token: () => reply('offline', 503) }).http;
    const { deps, db } = await world(offline);
    await postingTick(deps);
    writeSettings(db, {
      ...DEFAULT_SETTINGS,
      posting: { slots: [], paused: false, uploadEarly: false },
    });
    const { http, requests } = youtube({});
    const now = new Date('2026-10-03T12:30:00Z');
    await postingTick({ ...deps, http, now: () => now });
    const starts = requests.filter(
      (r) => r.method === 'POST' && r.url.pathname.startsWith('/upload'),
    );
    const publishAt = starts.map((r) => JSON.parse(r.body).status.publishAt as string);
    // 02 (19:00) still goes up; 01 (12:00, passed) waits for a free slot.
    expect(publishAt).toEqual(['2026-10-03T19:00:00.000Z']);
    expect(listPosts(db).find((p) => p.nn === '01')?.state).toBe('scheduled');
  });
});
