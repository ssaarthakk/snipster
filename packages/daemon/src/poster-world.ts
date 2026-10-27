import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  insertJob,
  listPosts,
  openDb,
  saveChannel,
  saveSource,
  setJobStatus,
  writeSecret,
  writeSettings,
} from '@snipster/core';
import { fakeHttp, jsonFixture, type Request, reply } from '@snipster/core/fake-http';
import { type DaemonEvent, DEFAULT_SETTINGS } from '@snipster/shared';
import { afterEach, beforeEach } from 'vitest';
import type { PosterDeps } from './poster.ts';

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
export function youtube(overrides: Overrides) {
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
export async function world(http = youtube({}).http, now = NOW) {
  const db = openDb(':memory:');
  const source = saveSource(db, {
    name: 'xQc',
    channelUrl: 'https://www.twitch.tv/xqc',
    niche: 'streamers',
    allowed: true,
    post: true,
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
    // A hold without failures is past the video's cap and posts on its own (gateOf).
    judge: {
      failures: verdict === 'hold' ? [{ kind: 'framing', detail: 'cut off' }] : [],
      summary: 's',
      verdict,
    },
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

export const states = (db: PosterDeps['db']) => listPosts(db).map((p) => [p.nn, p.slotAt, p.state]);
