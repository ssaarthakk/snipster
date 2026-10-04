import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { insertPost, updatePost } from '@snipster/core';
import { describe, expect, it } from 'vitest';
import { addSource, call, deps, finishedJob, jobsRoot } from './api-test-kit.ts';

// A finished job (Shorts 01 and 02, see finishedJob) whose Short 01 is public on YouTube and 02 is
// still scheduled, a folder no job uses any more, and the eval's folder.
async function setup() {
  const d = deps();
  const { id } = await addSource(d);
  const job = (await call(d, 'POST', '/jobs', { url: 'https://youtu.be/v1', sourceId: id }))
    .body as { id: string };
  await finishedJob(d, 'https://youtu.be/v1');
  const shorts = join(jobsRoot(), 'folder-v1', 'shorts');
  for (const nn of ['01', '02']) {
    await writeFile(join(shorts, `${nn}.mp4`), Buffer.alloc(3000));
    await writeFile(join(shorts, `${nn}.jpg`), Buffer.alloc(10));
    await writeFile(join(shorts, `${nn}.edl.json`), '{}');
  }
  const post = (nn: string) =>
    insertPost(d.db, {
      jobId: job.id,
      nn,
      niche: 'streamers',
      slotAt: '2026-10-04T12:00:00.000Z',
      title: nn,
    });
  updatePost(d.db, post('01').id, { state: 'published', videoId: 'yt1' });
  post('02');
  for (const folder of ['old-run', 'eval', 'refs']) {
    await mkdir(join(jobsRoot(), folder), { recursive: true });
    await writeFile(join(jobsRoot(), folder, 'source.mp4'), Buffer.alloc(5000));
  }
  return { d, shorts };
}

describe('storage', () => {
  it('reports the videos of Shorts already public and the folders no job uses', async () => {
    const { d } = await setup();
    expect((await call(d, 'GET', '/storage')).body).toEqual({
      published: { count: 1, bytes: 3000 },
      leftovers: { count: 1, bytes: 5000 },
    });
  });

  it('deletes only the videos of public Shorts, keeping their thumbnail and edit', async () => {
    const { d, shorts } = await setup();
    const freed = await call(d, 'POST', '/storage/published/free');
    expect(freed.body).toEqual({ freedBytes: 3000 });
    expect(existsSync(join(shorts, '01.mp4'))).toBe(false);
    expect(existsSync(join(shorts, '01.jpg'))).toBe(true);
    expect(existsSync(join(shorts, '01.edl.json'))).toBe(true);
    expect(existsSync(join(shorts, '02.mp4'))).toBe(true);
    const { clips } = (await call(d, 'GET', '/clips')).body as {
      clips: { nn: string; videoDeleted: boolean }[];
    };
    expect(clips.map((c) => [c.nn, c.videoDeleted])).toEqual([
      ['01', true],
      ['02', false],
    ]);
  });

  it('deletes the folders no job uses, but not a job’s, the eval’s or the references', async () => {
    const { d } = await setup();
    expect((await call(d, 'POST', '/storage/leftovers/free')).body).toEqual({ freedBytes: 5000 });
    expect(existsSync(join(jobsRoot(), 'old-run'))).toBe(false);
    expect(existsSync(join(jobsRoot(), 'eval'))).toBe(true);
    expect(existsSync(join(jobsRoot(), 'refs'))).toBe(true);
    expect(existsSync(join(jobsRoot(), 'folder-v1'))).toBe(true);
  });
});
