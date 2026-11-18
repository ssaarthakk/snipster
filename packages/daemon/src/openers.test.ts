import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { insertJob, insertPost, openDb, saveSource, updatePost } from '@snipster/core';
import type { PostState } from '@snipster/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recentOpeners } from './openers.ts';

let root = '';
let db: ReturnType<typeof openDb>;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'snipster-openers-'));
  db = openDb(':memory:');
});
afterEach(async () => {
  db.close();
  await rm(root, { recursive: true, force: true });
});

const jobDir = (url: string) => join(root, url.split('/').at(-1) ?? '');
const intent = (narration: { at: 'start' | 'end' | number; text: string }[]) => ({
  skip: null,
  hook: null,
  segments: [{ from: 0, to: 9 }],
  hookText: null,
  keepPauses: [],
  narration,
  meta: { title: 'T', description: '', hashtags: [] },
  thumbnailWord: 0,
  why: '',
});

// A post of job `n`'s Short 01 in that slot, with this design.
async function posted(n: number, slotAt: string, design: object, state: PostState = 'published') {
  const source = saveSource(db, {
    name: 's',
    channelUrl: null,
    niche: 'gta',
    allowed: true,
    post: true,
    cam: null,
  });
  const url = `https://youtu.be/v${n}`;
  insertJob(db, { id: `j${n}`, url, sourceId: source.id });
  await mkdir(join(jobDir(url), 'shorts'), { recursive: true });
  await writeFile(join(jobDir(url), 'shorts', '01.intent.json'), JSON.stringify(design));
  const post = insertPost(db, { jobId: `j${n}`, nn: '01', niche: 'gta', slotAt, title: 'T' });
  updatePost(db, post.id, { state });
}

describe('recentOpeners', () => {
  it('does list the latest posts’ first lines, newest first, skipping cancelled ones', async () => {
    await posted(1, '2026-11-10T12:00:00.000Z', intent([{ at: 'end', text: 'Older one' }]));
    await posted(
      2,
      '2026-11-12T12:00:00.000Z',
      intent([
        { at: 3, text: 'Later' },
        { at: 'start', text: 'Bro really' },
      ]),
    );
    await posted(
      3,
      '2026-11-13T12:00:00.000Z',
      intent([{ at: 'start', text: 'Cancelled' }]),
      'cancelled',
    );
    await posted(4, '2026-11-14T12:00:00.000Z', intent([]));
    expect(await recentOpeners(db, 'gta', jobDir)).toEqual(['Bro really', 'Older one']);
  });
});
