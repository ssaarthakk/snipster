// Your edits on the Review screen: a hook pick (16c), a trim (16f) or Fix & recheck. Each renders the
// Short again in the background (heal.ts), only before you decide, while its video is on disk and
// once its job is done.
import { existsSync } from 'node:fs';
import {
  finalIntent,
  getJob,
  intentPath,
  jobExists,
  latestShorts,
  listDecisions,
  trimmedIntent,
} from '@snipster/core';
import { gateOf, HookRequestSchema, type Job, TrimEditSchema } from '@snipster/shared';
import { type ApiDeps, type ApiResponse, error, type Handler, ok, withBody } from './api-http.ts';
import { jobDirIn } from './cleanup.ts';

// Why no Short of the job can be rendered again now, or null.
function locked(deps: ApiDeps, job: Job, nn: string): ApiResponse | null {
  if (job.freedAt) {
    return error(409, 'its source video was already deleted to free space');
  }
  if (listDecisions(deps.db).has(`${job.id}/${nn}`)) {
    return error(409, 'you already decided on this Short');
  }
  // A re-run job has its old intents beside a new transcript until design ends (Phase 17).
  if (job.status !== 'done') {
    return error(409, 'the job is running again: wait until it is done');
  }
  return null;
}

// The Short's job, folder, list entry and current intent, or why it can't be edited now.
async function editable(deps: ApiDeps, jobId: string, nn: string) {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  const job = getJob(deps.db, jobId);
  const dir = jobDirIn(deps, job);
  const short = ((await latestShorts(dir)) ?? []).find((s) => s.nn === nn && s.error === null);
  if (!short || !existsSync(intentPath(dir, nn))) {
    return error(404, 'unknown Short');
  }
  const refusal = locked(deps, job, nn);
  if (refusal) {
    return refusal;
  }
  if (deps.healing(jobId, nn)) {
    return error(409, 'the Short is still rendering');
  }
  return { job, dir, short, intent: await finalIntent(dir, nn) };
}
const refused = (found: Awaited<ReturnType<typeof editable>>): found is ApiResponse =>
  'status' in found;

// One of the Short's own hook options, and no other text.
export const hookClip = withBody(
  HookRequestSchema,
  async (deps, request, [jobId = '', nn = '']) => {
    const found = await editable(deps, jobId, nn);
    if (refused(found)) {
      return found;
    }
    if (!found.intent.hookOptions.includes(request.hookText)) {
      return error(409, 'pick one of the Short’s hook options');
    }
    deps.refix(found.job, nn, { ...found.intent, hookText: request.hookText });
    return ok(null, 202);
  },
);

// The start or the end a second earlier or later, snapped to a word.
export const trimClip = withBody(TrimEditSchema, async (deps, edit, [jobId = '', nn = '']) => {
  const found = await editable(deps, jobId, nn);
  if (refused(found)) {
    return found;
  }
  const trimmed = await trimmedIntent(found.dir, found.short.candidateId, found.intent, edit);
  if (typeof trimmed === 'string') {
    return error(409, trimmed);
  }
  deps.refix(found.job, nn, trimmed);
  return ok(null, 202);
});

// Fix & recheck: only a Short the safety check held for a failure.
export const healClip: Handler = async (deps, _body, [jobId = '', nn = '']) => {
  if (!jobExists(deps.db, jobId)) {
    return error(404, 'unknown job');
  }
  const job = getJob(deps.db, jobId);
  const short = ((await latestShorts(jobDirIn(deps, job))) ?? []).find((s) => s.nn === nn);
  if (!short || gateOf(short.judge) !== 'held') {
    return error(409, 'only a Short the safety check held can be fixed');
  }
  const refusal = locked(deps, job, nn);
  if (refusal) {
    return refusal;
  }
  deps.heal(job, nn);
  return ok(null, 202);
};
