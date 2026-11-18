// Every finished Short the poster could post, read from the job folders: the gate's verdict, your
// decision, its source (niche, posting on), the spans it cuts, its file and the text to upload with.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  type Candidate,
  type Credit,
  compilationCredit,
  edlFile,
  getSource,
  intentPath,
  isCompilation,
  latestShorts,
  listDecisions,
  listJobs,
  readJson,
  shortFile,
} from '@snipster/core';
import {
  EdlIntentSchema,
  type FormatFamily,
  gateOf,
  type Job,
  type Metadata,
  MetadataSchema,
  type RenderEdl,
  RenderEdlSchema,
} from '@snipster/shared';

export type ShortInfo = Candidate & {
  readonly file: string;
  readonly meta: RenderEdl['meta'];
  // The video it was cut from, credited first in the description.
  readonly credit: Credit;
};

export const shortKey = (jobId: string, nn: string) => `${jobId}/${nn}`;

// yt-dlp's upload date ("20261002"), or when the job was created.
function streamTime(metadata: Metadata | null, job: Job): string {
  const day = /^(\d{4})(\d{2})(\d{2})$/.exec(metadata?.uploadDate ?? '');
  return day ? `${day[1]}-${day[2]}-${day[3]}T00:00:00.000Z` : job.createdAt;
}

// A reveal or a guess is a twist to the posting rotation (16h).
async function designedFormat(dir: string, nn: string): Promise<FormatFamily> {
  const path = intentPath(dir, nn);
  const format = existsSync(path) ? (await readJson(path, EdlIntentSchema)).format : 'single';
  return format === 'single' ? 'single' : 'twist';
}

async function jobShorts(db: DatabaseSync, job: Job, dir: string): Promise<ShortInfo[]> {
  const source = job.sourceId ? getSource(db, job.sourceId) : null;
  const shorts = ((await latestShorts(dir)) ?? []).filter((s) => s.error === null);
  if (!source || !shorts.length) {
    return [];
  }
  const metaPath = join(dir, 'metadata.json');
  const metadata = existsSync(metaPath) ? await readJson(metaPath, MetadataSchema) : null;
  const decisions = listDecisions(db);
  const credit = isCompilation(job.url)
    ? await compilationCredit(dir)
    : { title: metadata?.title ?? job.url, url: job.url, channel: metadata?.channel ?? null };
  const found: ShortInfo[] = [];
  for (const short of shorts.filter((s) => existsSync(join(dir, edlFile(s.nn))))) {
    const edl = await readJson(join(dir, edlFile(short.nn)), RenderEdlSchema);
    const format = isCompilation(job.url) ? 'compilation' : await designedFormat(dir, short.nn);
    found.push({
      jobId: job.id,
      nn: short.nn,
      niche: source.niche,
      sourceId: source.id,
      post: source.post,
      gate: gateOf(short.judge),
      decision: decisions.get(shortKey(job.id, short.nn)) ?? null,
      streamAt: streamTime(metadata, job),
      spans: edl.inputs.map((i) => ({ start: i.srcStart, end: i.srcEnd })),
      title: edl.meta.title,
      format,
      file: join(dir, shortFile(short.nn)),
      meta: edl.meta,
      credit,
    });
  }
  return found;
}

export async function gatherShorts(
  db: DatabaseSync,
  jobDir: (job: Job) => string,
): Promise<Map<string, ShortInfo>> {
  const all = new Map<string, ShortInfo>();
  for (const job of listJobs(db).filter((j) => j.status === 'done')) {
    for (const short of await jobShorts(db, job, jobDir(job))) {
      all.set(shortKey(short.jobId, short.nn), short);
    }
  }
  return all;
}
