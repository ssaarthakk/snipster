// Jobs (the queue) and the finished Shorts they produced, with your decisions (product-plan §12).
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  deleteJob,
  deletePost,
  getJob,
  getSource,
  insertJob,
  intentPath,
  jobExists,
  latestShorts,
  listDecisions,
  listDriveUploads,
  listJobs,
  listPosts,
  retryNow,
  setDecision,
  shortFile,
} from '@snipster/core';
import {
  type Clip,
  CreateJobRequestSchema,
  DecisionRequestSchema,
  EdlIntentSchema,
  GradesSchema,
  gateOf,
  type Job,
  type JobLog,
  MediaSchema,
  MergedSchema,
  MetadataSchema,
  MomentStartsSchema,
  SourceInfoSchema,
} from '@snipster/shared';
import { type ApiDeps, error, type Handler, ok, withBody } from './api-http.ts';
import { folderInUse, freeIfReady, freeJob, jobDirIn } from './cleanup.ts';
import { noShortsReason } from './no-shorts.ts';

// Nothing is processed from a source that is not allowed (CLAUDE.md).
export const createJob = withBody(CreateJobRequestSchema, (deps, request) => {
  const source = getSource(deps.db, request.sourceId);
  if (!source) {
    return error(400, 'unknown source');
  }
  if (!source.allowed) {
    return error(400, 'the source is not allowed');
  }
  const job = insertJob(deps.db, { id: randomUUID(), url: request.url, sourceId: source.id });
  deps.wake();
  return ok(job, 201);
});

const readIfExists = async (path: string) => (existsSync(path) ? readFile(path, 'utf8') : null);

// A job file the screens show extras from (moment times, title, length). A file that is missing,
// or half written by a running step, is treated as not known yet (and logged), so one job can't
// break the list of every job.
async function readJsonIfExists<T>(path: string, schema: { parse: (data: unknown) => T }) {
  const text = await readIfExists(path);
  try {
    return text === null ? null : schema.parse(JSON.parse(text));
  } catch (error) {
    process.stderr.write(`daemon: skipped unreadable ${path}: ${String(error)}\n`);
    return null;
  }
}

// Where each moment starts in the stream, and the stream's title (null while not known).
async function streamInfo(dir: string) {
  const merged = await readJsonIfExists(join(dir, 'merged.json'), MomentStartsSchema);
  const metadata = await readJsonIfExists(join(dir, 'metadata.json'), MetadataSchema);
  const starts = new Map(merged?.candidates.map((c) => [c.id, c.spans[0]?.start ?? null]));
  return {
    startOf: (candidateId: string | undefined) => starts.get(candidateId ?? '') ?? null,
    streamTitle: metadata?.title ?? null,
  };
}

type Known = {
  // Your decisions and each Short's post (a cancelled one too: it won't be posted again), by
  // "jobId/nn".
  readonly decisions: ReadonlyMap<string, Clip['decision']>;
  readonly posts: ReadonlyMap<string, Clip['post']>;
  readonly drive: ReturnType<typeof listDriveUploads>;
};

// One job's finished Shorts.
async function jobClips(deps: ApiDeps, job: Job, known: Known): Promise<Clip[]> {
  const folder = deps.jobFolder(job.url);
  const dir = join(deps.jobsDir(), folder);
  const shorts = ((await latestShorts(dir)) ?? []).filter((s) => s.error === null);
  if (!shorts.length) {
    return [];
  }
  const source = job.sourceId ? getSource(deps.db, job.sourceId) : null;
  const { startOf, streamTitle } = await streamInfo(dir);
  const clip = async (short: (typeof shorts)[number]): Promise<Clip> => {
    const intent = await readJsonIfExists(intentPath(dir, short.nn), EdlIntentSchema);
    return {
      jobId: job.id,
      folder,
      nn: short.nn,
      title: short.title ?? short.nn,
      durationS: short.durationS ?? 0,
      sourceName: source?.name ?? null,
      niche: source?.niche ?? null,
      momentAtS: startOf(short.candidateId),
      streamTitle,
      videoDeleted: !existsSync(join(dir, shortFile(short.nn))),
      gate: gateOf(short.judge),
      failures: short.judge?.failures ?? [],
      decision: known.decisions.get(`${job.id}/${short.nn}`) ?? null,
      hookText: intent?.hookText ?? null,
      hookOptions: intent?.hookOptions ?? [],
      healing: deps.healing(job.id, short.nn),
      post: known.posts.get(`${job.id}/${short.nn}`) ?? null,
      driveLink: known.drive.get(`${job.id}/${short.nn}`)?.link ?? null,
      postable: source?.post ?? false,
    };
  };
  return Promise.all(shorts.map(clip));
}

// Every job's finished Shorts (newest job first), with the gate's verdict and your decision.
export const listClips: Handler = async (deps) => {
  const known: Known = {
    decisions: listDecisions(deps.db),
    posts: new Map(
      listPosts(deps.db).map((p) => [`${p.jobId}/${p.nn}`, { slotAt: p.slotAt, state: p.state }]),
    ),
    drive: listDriveUploads(deps.db),
  };
  const perJob = await Promise.all(listJobs(deps.db).map((job) => jobClips(deps, job, known)));
  return ok({ clips: perJob.flat() });
};

// Fix & recheck: only a Short the safety check held for a failure, that you haven't decided on,
// whose source video is still on disk (the heal renders it again).
export const healClip: Handler = async (deps, _body, [jobId = '', nn = '']) => {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  const job = getJob(deps.db, jobId);
  const short = ((await latestShorts(jobDirIn(deps, job))) ?? []).find((s) => s.nn === nn);
  if (!short || gateOf(short.judge) !== 'held') {
    return error(409, 'only a Short the safety check held can be fixed');
  }
  if (job.freedAt) {
    return error(409, 'its source video was already deleted to free space');
  }
  if (listDecisions(deps.db).has(`${jobId}/${nn}`)) {
    return error(409, 'you already decided on this Short');
  }
  deps.heal(job, nn);
  return ok(null, 202);
};

// Cleared or rejected: a post that isn't uploaded yet (or was cancelled) goes, so the Short is back
// in review and never uploads. One already on YouTube stays (delete it in Studio).
function takeBack(deps: ApiDeps, jobId: string, nn: string) {
  const post = listPosts(deps.db).find((p) => p.jobId === jobId && p.nn === nn);
  if (post && (post.state === 'scheduled' || post.state === 'cancelled')) {
    deletePost(deps.db, post.id);
  }
}

// A decision may complete a job's Shorts, which frees its source files (cleanup.ts).
export const decide = withBody(
  DecisionRequestSchema,
  async (deps, request, [jobId = '', nn = '']) => {
    if (!jobExists(deps.db, jobId)) {
      return error(404, 'unknown job');
    }
    setDecision(deps.db, { jobId, nn, decision: request.decision });
    if (request.decision !== 'approved') {
      takeBack(deps, jobId, nn);
    }
    await freeIfReady(deps, jobId);
    return ok(null, 204);
  },
);

const LOG_LINES = 200;

// The last lines of a job's log, and its source's length and title once fetched (the Queue's card
// and time left).
export const jobLog: Handler = async (deps, _body, [jobId = '']) => {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  const job = getJob(deps.db, jobId);
  const dir = jobDirIn(deps, job);
  const log = await readIfExists(join(dir, 'logs', 'job.log'));
  // A link's job knows its length from the audio (Phase 9), a local file's from the video.
  const media = await readJsonIfExists(join(dir, 'media.json'), MediaSchema);
  const probe = await readJsonIfExists(join(dir, 'probe.json'), SourceInfoSchema);
  const metadata = await readJsonIfExists(join(dir, 'metadata.json'), MetadataSchema);
  const body: JobLog = {
    lines: log ? log.trimEnd().split('\n').slice(-LOG_LINES) : [],
    durationS: media?.durationS ?? probe?.durationS ?? null,
    title: metadata?.title ?? null,
    noShorts:
      job.status === 'done'
        ? noShortsReason(
            await readJsonIfExists(join(dir, 'merged.json'), MergedSchema),
            (await latestShorts(dir)) ?? [],
            (await readJsonIfExists(join(dir, 'grades.json'), GradesSchema))?.grades,
          )
        : null,
  };
  return ok(body);
};

// Queues a failed job again, or a finished one that made no Shorts (a step fixed since, like
// transcribe's language vote, then reruns). Finished steps are cached, so it resumes at the step that
// failed or changed. A job with Shorts is never rerun: your decisions belong to them.
export const retryJob: Handler = async (deps, _body, [jobId = '']) => {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  const job = getJob(deps.db, jobId);
  const shorts = (await latestShorts(jobDirIn(deps, job))) ?? [];
  const empty = job.status === 'done' && shorts.every((s) => s.error !== null);
  if (job.status !== 'failed' && !empty) {
    return error(409, 'only a failed job, or a finished one with no Shorts, can be retried');
  }
  // A live cut is a file on this PC, deleted a week after it was made.
  if (job.origin === 'live' && !existsSync(job.url)) {
    return error(409, 'this live cut’s recording was deleted, so it can’t run again');
  }
  retryNow(deps.db, jobId);
  deps.wake();
  return ok(getJob(deps.db, jobId));
};

// Starts a queued job now (a found one too, outside the nightly window); a running job pauses for
// it and resumes after.
export const startJob: Handler = (deps, _body, [jobId = '']) => {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  if (getJob(deps.db, jobId).status !== 'pending') {
    return error(409, 'only a queued job can be started now');
  }
  deps.startNow(jobId);
  deps.wake();
  return ok(getJob(deps.db, jobId));
};

// Stops a queued, running or waiting job for good (until you retry it). A running one ends a moment
// later, once its processes are killed; the job event says so.
export const cancelJob: Handler = (deps, _body, [jobId = '']) => {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  const { status } = getJob(deps.db, jobId);
  if (status === 'done' || status === 'failed') {
    return error(409, 'the job has already ended');
  }
  deps.cancel(jobId);
  return ok(null, 204);
};

// Frees a finished job's source files now (the Queue's "Free space").
export const freeNow: Handler = async (deps, _body, [jobId = '']) => {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  const job = getJob(deps.db, jobId);
  if (job.status !== 'done' && job.status !== 'failed') {
    return error(409, 'the job is not finished');
  }
  if (folderInUse(job, listJobs(deps.db), deps.jobFolder)) {
    return error(409, 'another job of the same link is still running');
  }
  return ok({ freedBytes: await freeJob(deps, job) });
};

// Queue › Delete on a failed (or cancelled) job: the row and, unless another job of the same link
// uses it, its folder. A Short of it already on YouTube keeps the job (its stats need it).
export const removeJob: Handler = async (deps, _body, [jobId = '']) => {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  const job = getJob(deps.db, jobId);
  if (job.status !== 'failed') {
    return error(409, 'only a failed job can be deleted');
  }
  if (listPosts(deps.db).some((p) => p.jobId === jobId && p.videoId)) {
    return error(409, 'a Short of this job is already on YouTube');
  }
  const jobs = listJobs(deps.db);
  const shared = jobs.some(
    (j) => j.id !== job.id && deps.jobFolder(j.url) === deps.jobFolder(job.url),
  );
  deleteJob(deps.db, jobId);
  if (!shared) {
    await rm(jobDirIn(deps, job), { recursive: true, force: true });
  }
  return ok(null, 204);
};
