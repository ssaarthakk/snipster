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
  liveCutStarts,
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
  type Source,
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

// What the description credits. A live cut's file is on this PC: its stream is credited by the
// channel's link.
async function creditOf(job: Job, source: Source, dir: string, metadata: Metadata | null) {
  if (isCompilation(job.url)) {
    return compilationCredit(dir);
  }
  return job.origin === 'live'
    ? { title: metadata?.title ?? source.name, url: source.channelUrl ?? '', channel: source.name }
    : { title: metadata?.title ?? job.url, url: job.url, channel: metadata?.channel ?? null };
}

// Epoch s: a live job's cut start, else its stream's start from the metadata.
const startedAtOf = (
  job: Job,
  metadata: Metadata | null,
  cutStarts: ReadonlyMap<string, number>,
) => {
  const cut = cutStarts.get(job.id);
  return cut === undefined ? (metadata?.startedAt ?? null) : cut / 1000;
};

// `cutStarts`: each live job's cut start (epoch ms).
type JobPlace = { readonly dir: string; readonly cutStarts: ReadonlyMap<string, number> };

async function jobShorts(
  db: DatabaseSync,
  job: Job,
  { dir, cutStarts }: JobPlace,
): Promise<ShortInfo[]> {
  const source = job.sourceId ? getSource(db, job.sourceId) : null;
  const shorts = ((await latestShorts(dir)) ?? []).filter((s) => s.error === null);
  if (!source || !shorts.length) {
    return [];
  }
  const metaPath = join(dir, 'metadata.json');
  const metadata = existsSync(metaPath) ? await readJson(metaPath, MetadataSchema) : null;
  const decisions = listDecisions(db);
  const credit = await creditOf(job, source, dir, metadata);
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
      live: job.origin === 'live',
      startedAt: startedAtOf(job, metadata, cutStarts),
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
  const cutStarts = liveCutStarts(db);
  for (const job of listJobs(db).filter((j) => j.status === 'done')) {
    for (const short of await jobShorts(db, job, { dir: jobDir(job), cutStarts })) {
      all.set(shortKey(short.jobId, short.nn), short);
    }
  }
  return all;
}
