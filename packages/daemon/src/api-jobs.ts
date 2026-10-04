// Jobs (the queue) and the finished Shorts they produced, with your decisions (product-plan §12).
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  getJob,
  getSource,
  insertJob,
  jobExists,
  latestShorts,
  listDecisions,
  listJobs,
  listPosts,
  setDecision,
  setJobStatus,
} from '@snipster/core';
import {
  type Clip,
  CreateJobRequestSchema,
  DecisionRequestSchema,
  type JobLog,
  MediaSchema,
  SourceInfoSchema,
} from '@snipster/shared';
import { error, type Handler, ok, withBody } from './api-http.ts';
import { freeIfReady, freeJob, jobDirIn } from './cleanup.ts';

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

// Every job's finished Shorts (newest job first), with the gate's verdict and your decision.
export const listClips: Handler = async (deps) => {
  const decisions = listDecisions(deps.db);
  // Each Short's post (a cancelled one too: it won't be posted again), by "jobId/nn".
  const posts = new Map(
    listPosts(deps.db).map((p) => [`${p.jobId}/${p.nn}`, { slotAt: p.slotAt, state: p.state }]),
  );
  const clips: Clip[] = [];
  for (const job of listJobs(deps.db)) {
    const folder = deps.jobFolder(job.url);
    const shorts = (await latestShorts(join(deps.jobsDir(), folder))) ?? [];
    const sourceName = job.sourceId ? (getSource(deps.db, job.sourceId)?.name ?? null) : null;
    for (const short of shorts.filter((s) => s.error === null)) {
      clips.push({
        jobId: job.id,
        folder,
        nn: short.nn,
        title: short.title ?? short.nn,
        durationS: short.durationS ?? 0,
        sourceName,
        verdict: short.judge?.verdict ?? null,
        failures: short.judge?.failures ?? [],
        decision: decisions.get(`${job.id}/${short.nn}`) ?? null,
        post: posts.get(`${job.id}/${short.nn}`) ?? null,
      });
    }
  }
  return ok({ clips });
};

// A decision may complete a job's Shorts, which frees its source files (cleanup.ts).
export const decide = withBody(
  DecisionRequestSchema,
  async (deps, request, [jobId = '', nn = '']) => {
    if (!jobExists(deps.db, jobId)) {
      return error(404, 'unknown job');
    }
    setDecision(deps.db, { jobId, nn, decision: request.decision });
    await freeIfReady(deps, jobId);
    return ok(null, 204);
  },
);

const LOG_LINES = 200;

const readIfExists = async (path: string) => (existsSync(path) ? readFile(path, 'utf8') : null);

// The last lines of a job's log, and its source's length once fetched (the Queue's time left).
export const jobLog: Handler = async (deps, _body, [jobId = '']) => {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  const dir = jobDirIn(deps, getJob(deps.db, jobId));
  const log = await readIfExists(join(dir, 'logs', 'job.log'));
  // A link's job knows its length from the audio (Phase 9), a local file's from the video.
  const media = await readIfExists(join(dir, 'media.json'));
  const probe = await readIfExists(join(dir, 'probe.json'));
  const durationS = media
    ? MediaSchema.parse(JSON.parse(media)).durationS
    : probe
      ? SourceInfoSchema.parse(JSON.parse(probe)).durationS
      : null;
  const body: JobLog = { lines: log ? log.trimEnd().split('\n').slice(-LOG_LINES) : [], durationS };
  return ok(body);
};

// Queues a failed job again; its finished steps are cached, so it resumes at the step that failed.
export const retryJob: Handler = (deps, _body, [jobId = '']) => {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  if (getJob(deps.db, jobId).status !== 'failed') {
    return error(409, 'only a failed job can be retried');
  }
  setJobStatus(deps.db, jobId, 'pending');
  deps.wake();
  return ok(getJob(deps.db, jobId));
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
  return ok({ freedBytes: await freeJob(deps, job) });
};
