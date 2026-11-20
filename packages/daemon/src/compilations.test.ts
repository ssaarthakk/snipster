import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  insertJob,
  jobIdFor,
  listJobs,
  openDb,
  saveSource,
  setDecision,
  setJobStatus,
} from '@snipster/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { compilationCandidates, queueCompilation } from './compilations.ts';

const NOW = new Date('2026-11-18T12:00:00');
let jobsDir = '';
let db: ReturnType<typeof openDb>;
beforeEach(async () => {
  jobsDir = await mkdtemp(join(tmpdir(), 'snipster-comps-'));
  db = openDb(':memory:');
});
afterEach(async () => {
  db.close();
  await rm(jobsDir, { recursive: true, force: true });
});

const source = (name: string) =>
  saveSource(db, {
    name,
    channelUrl: `https://www.twitch.tv/${name}`,
    niche: 'streamers',
    allowed: true,
    post: true,
    cam: null,
  });

// A finished job of `sourceId` with one Short you approved, its clean copy on disk. `spoken: false`:
// the streamer says nothing (only the narrator's caption).
async function finishedJob(
  n: number,
  sourceId: string,
  { clean = true, approved = true, spoken = true } = {},
) {
  const url = `https://www.twitch.tv/videos/${n}`;
  const job = insertJob(db, { id: `j${n}`, url, sourceId });
  setJobStatus(db, job.id, 'done');
  const dir = join(jobsDir, jobIdFor(url));
  await mkdir(join(dir, 'shorts'), { recursive: true });
  const write = (file: string, data: unknown) => writeFile(join(dir, file), JSON.stringify(data));
  await write('metadata.json', {
    title: `GTA 6 day ${n}`,
    description: '',
    channel: null,
    uploadDate: null,
  });
  await write('shorts/rendered.json', {
    shorts: [{ nn: '01', candidateId: 'c1', error: null, title: `Short ${n}` }],
  });
  const caption = (text: string, start: number) => ({
    text,
    start,
    end: start + 0.3,
    lineStart: true,
  });
  await write('shorts/01.edl.json', {
    source: { width: 1920, height: 1080 },
    fps: 30,
    action: false,
    inputs: [],
    pieces: [],
    captions: [caption('Narrated', 0.2), ...(spoken ? [caption('Oh', 2)] : [])],
    hookText: null,
    narration: [{ file: 'n.flac', start: 0, durationS: 1 }],
    durationS: 10,
    thumbnailS: 1,
    meta: { title: 't', description: '', hashtags: [] },
  });
  if (clean) {
    await writeFile(join(dir, 'shorts', '01.clean.mp4'), '');
  }
  if (approved) {
    setDecision(db, { jobId: job.id, nn: '01', decision: 'approved' });
  }
}

describe('compilationCandidates', () => {
  it('does offer approved Shorts with a clean copy, with only the streamer’s words', async () => {
    const xqc = source('xqc');
    await finishedJob(1, xqc.id);
    await finishedJob(2, xqc.id, { clean: false });
    await finishedJob(3, xqc.id, { approved: false });
    const found = await compilationCandidates(db, jobsDir, 'streamers', NOW);
    expect(found.map((c) => c.title)).toEqual(['Short 1']);
    expect(found[0]).toMatchObject({
      streamer: 'xqc',
      words: [{ text: 'Oh', start: 2, end: 2.3 }],
    });
  });

  it('does skip a wordless Short, since its clips are word ranges', async () => {
    const xqc = source('xqc');
    await finishedJob(1, xqc.id, { spoken: false });
    expect(await compilationCandidates(db, jobsDir, 'streamers', NOW)).toEqual([]);
  });
});

describe('queueCompilation', () => {
  it('does queue one compilation a day once there are 5 candidates', async () => {
    const xqc = source('xqc');
    for (const n of [1, 2, 3, 4]) {
      await finishedJob(n, xqc.id);
    }
    expect(await queueCompilation(db, jobsDir, NOW)).toBeNull();
    await finishedJob(5, xqc.id);
    expect(await queueCompilation(db, jobsDir, NOW)).toMatchObject({ url: 'comp:2026-11-18' });
    expect(await queueCompilation(db, jobsDir, NOW)).toBeNull();
    expect(listJobs(db).filter((j) => j.url.startsWith('comp:'))).toHaveLength(1);
  });
});
