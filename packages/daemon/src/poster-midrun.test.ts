import { listPosts, saveSource, updatePost, writeSettings } from '@snipster/core';
import { reply } from '@snipster/core/fake-http';
import { DEFAULT_SETTINGS } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { type PosterDeps, postingTick } from './poster.ts';
import { world, youtube } from './poster-world.ts';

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
