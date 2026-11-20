// Compilations (16e, ADR-0014): the finished Shorts a Top 5 or a montage may cut from, and one
// compilation job a day once a channel has enough of them. Its Short waits in Review: the safety
// check never judged it, so it posts only once you approve it.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  COMP_PREFIX,
  cleanFile,
  edlFile,
  getSource,
  insertJob,
  isCompilation,
  jobIdFor,
  latestShorts,
  listDecisions,
  listJobs,
  readJson,
  readSettings,
  streamWords,
} from '@snipster/core';
import {
  autoPosts,
  type CompCandidate,
  gateOf,
  type Job,
  MetadataSchema,
  RenderEdlSchema,
} from '@snipster/shared';

const RECENT_MS = 7 * 24 * 60 * 60_000;
// A ranking needs 5; Claude sees at most 20, newest first.
const MIN_CANDIDATES = 5;
const MAX_CANDIDATES = 20;

type Found = {
  readonly candidate: CompCandidate;
  readonly sourceId: string;
  readonly niche: string;
};

type Scan = {
  readonly db: DatabaseSync;
  readonly jobsDir: string;
  readonly focus: readonly string[];
  readonly decisions: ReadonlyMap<string, string>;
};

// A finished job's Shorts that are posting (cleared, or approved by you) and still have a clean copy.
async function jobCandidates(scan: Scan, job: Job): Promise<Found[]> {
  const source = job.sourceId ? getSource(scan.db, job.sourceId) : null;
  const folder = jobIdFor(job.url);
  const dir = join(scan.jobsDir, folder);
  if (!source?.allowed || !source.post || !existsSync(join(dir, 'metadata.json'))) {
    return [];
  }
  const { title } = await readJson(join(dir, 'metadata.json'), MetadataSchema);
  if (scan.focus.length && !scan.focus.some((w) => title.toLowerCase().includes(w))) {
    return [];
  }
  const posting = ((await latestShorts(dir)) ?? []).filter(
    (s) =>
      s.error === null &&
      (autoPosts(gateOf(s.judge)) || scan.decisions.get(`${job.id}/${s.nn}`) === 'approved') &&
      existsSync(join(dir, cleanFile(s.nn))),
  );
  const found = await Promise.all(
    posting.map(async (s) => {
      const edl = await readJson(join(dir, edlFile(s.nn)), RenderEdlSchema);
      const candidate = {
        id: `${folder}/${s.nn}`,
        file: join(dir, cleanFile(s.nn)),
        title: s.title ?? title,
        streamer: source.name,
        url: job.url,
        words: streamWords(edl),
      };
      return { candidate, sourceId: source.id, niche: source.niche };
    }),
  );
  // A compilation's clips are word ranges: a wordless Short (17c) has nothing to cut from.
  return found.filter((f) => f.candidate.words.length > 0);
}

// Every channel's candidates from the last week, newest first.
async function allCandidates(db: DatabaseSync, jobsDir: string, now: Date): Promise<Found[]> {
  const focus = readSettings(db).autonomy.focusGame.titleWords.map((w) => w.toLowerCase());
  const scan = { db, jobsDir, focus, decisions: listDecisions(db) };
  const recent = listJobs(db).filter(
    (j) =>
      j.status === 'done' &&
      !isCompilation(j.url) &&
      now.getTime() - Date.parse(j.createdAt) < RECENT_MS,
  );
  return (await Promise.all(recent.map((j) => jobCandidates(scan, j)))).flat();
}

const ofNiche = (found: readonly Found[], niche: string) =>
  found.filter((f) => f.niche === niche).slice(0, MAX_CANDIDATES);

// What a compilation for this channel niche picks from: one compilation posts to one channel.
export async function compilationCandidates(
  db: DatabaseSync,
  jobsDir: string,
  niche: string,
  now = new Date(),
): Promise<CompCandidate[]> {
  return ofNiche(await allCandidates(db, jobsDir, now), niche).map((f) => f.candidate);
}

// Today's compilation job, for the niche with the most candidates, once it has enough and none was
// queued today.
export async function queueCompilation(db: DatabaseSync, jobsDir: string, now = new Date()) {
  const url = `${COMP_PREFIX}${now.toLocaleDateString('en-CA')}`;
  const off = readSettings(db).autonomy.formatMix.compilations === 0;
  if (off || listJobs(db).some((j) => j.url === url)) {
    return null;
  }
  const found = await allCandidates(db, jobsDir, now);
  const counts = new Map<string, number>();
  for (const f of found) {
    counts.set(f.niche, (counts.get(f.niche) ?? 0) + 1);
  }
  const [niche = ''] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
  const top = ofNiche(found, niche);
  const sourceId = top[0]?.sourceId;
  if (top.length < MIN_CANDIDATES || !sourceId) {
    return null;
  }
  return insertJob(db, { id: randomUUID(), url, sourceId, origin: 'auto' });
}
