// Routes of the daemon's local HTTP API. Pure request → response, so it is tested without a socket.
// (The live event stream, /events, is served in main.ts.)

import { listJobs, listSources, readSettings, writeSettings } from '@snipster/core';
import { SettingsSchema } from '@snipster/shared';
import {
  connectChannel,
  connectDrive,
  disconnectChannel,
  getChannels,
  getCredentials,
  putGoogleClient,
  putTwitchClient,
} from './api-channels.ts';
import { hookClip, trimClip } from './api-edits.ts';
import {
  type ApiDeps,
  type ApiRequest,
  type ApiResponse,
  error,
  type Handler,
  ok,
  withBody,
} from './api-http.ts';
import {
  cancelJob,
  createJob,
  decide,
  freeNow,
  healClip,
  jobLog,
  listClips,
  removeJob,
  retryJob,
  startJob,
} from './api-jobs.ts';
import {
  cancelPost,
  dismiss,
  getAlerts,
  getPosts,
  getWaiting,
  postWaiting,
  retryPost,
  scheduleClip,
} from './api-posts.ts';
import { research } from './api-research.ts';
import { createSource, frame, removeSource, updateSource } from './api-sources.ts';
import { getStats, learnNow, putActiveStyle } from './api-stats.ts';
import { freeLeftovers, freePublished, getStorage } from './api-storage.ts';
import { designVoices, getVoice, pickVoice } from './api-voice.ts';
import { liveNow, recordStream, stopStream } from './live.ts';

export type { ApiDeps, ApiRequest } from './api-http.ts';

// Method, path pattern (its groups become the handler's params), handler.
const ROUTES: readonly [string, RegExp, Handler][] = [
  ['GET', /^\/health$/, () => ok({ ok: true })],
  ['GET', /^\/status$/, async (deps) => ok({ checks: await deps.checks() })],
  ['GET', /^\/niches$/, (deps) => ok({ niches: deps.niches() })],
  ['GET', /^\/sources$/, (deps) => ok({ sources: listSources(deps.db) })],
  ['POST', /^\/sources$/, createSource],
  ['POST', /^\/sources\/frame$/, frame],
  ['PUT', /^\/sources\/([^/]+)$/, updateSource],
  ['DELETE', /^\/sources\/([^/]+)$/, removeSource],
  ['GET', /^\/jobs$/, (deps) => ok({ jobs: listJobs(deps.db) })],
  ['POST', /^\/jobs$/, createJob],
  ['GET', /^\/jobs\/([^/]+)\/log$/, jobLog],
  ['POST', /^\/jobs\/([^/]+)\/retry$/, retryJob],
  ['POST', /^\/jobs\/([^/]+)\/cancel$/, cancelJob],
  ['POST', /^\/jobs\/([^/]+)\/start$/, startJob],
  ['POST', /^\/jobs\/([^/]+)\/free$/, freeNow],
  ['DELETE', /^\/jobs\/([^/]+)$/, removeJob],
  ['GET', /^\/clips$/, listClips],
  ['POST', /^\/clips\/([^/]+)\/([^/]+)$/, decide],
  ['POST', /^\/clips\/([^/]+)\/([^/]+)\/heal$/, healClip],
  ['POST', /^\/clips\/([^/]+)\/([^/]+)\/hook$/, hookClip],
  ['POST', /^\/clips\/([^/]+)\/([^/]+)\/trim$/, trimClip],
  ['POST', /^\/clips\/([^/]+)\/([^/]+)\/schedule$/, scheduleClip],
  ['GET', /^\/channels$/, getChannels],
  ['POST', /^\/channels\/connect$/, connectChannel],
  ['DELETE', /^\/channels\/([^/]+)$/, disconnectChannel],
  ['POST', /^\/drive\/connect$/, connectDrive],
  ['GET', /^\/credentials$/, getCredentials],
  ['PUT', /^\/credentials\/google$/, putGoogleClient],
  ['PUT', /^\/credentials\/twitch$/, putTwitchClient],
  ['GET', /^\/posts$/, getPosts],
  ['POST', /^\/posts\/([^/]+)\/cancel$/, cancelPost],
  ['POST', /^\/posts\/([^/]+)\/retry$/, retryPost],
  ['GET', /^\/posts\/waiting$/, getWaiting],
  ['POST', /^\/posts\/waiting\/schedule$/, postWaiting],
  ['GET', /^\/setup$/, (deps) => ok(deps.setup.state())],
  [
    'POST',
    /^\/setup\/retry$/,
    (deps) => {
      deps.setup.retry();
      return ok(null, 204);
    },
  ],
  ['GET', /^\/storage$/, getStorage],
  ['POST', /^\/storage\/published\/free$/, freePublished],
  ['POST', /^\/storage\/leftovers\/free$/, freeLeftovers],
  ['GET', /^\/alerts$/, getAlerts],
  ['GET', /^\/live$/, () => ok(liveNow(Date.now()))],
  // Queue › Live now: stop recording one stream, or record a stopped one again.
  [
    'POST',
    /^\/live\/([^/]+)\/stop$/,
    (_deps, _body, [id = '']) =>
      stopStream(id) ? ok(null, 204) : error(404, 'that stream is not being recorded'),
  ],
  [
    'POST',
    /^\/live\/([^/]+)\/record$/,
    (_deps, _body, [id = '']) => {
      recordStream(id);
      return ok(null, 204);
    },
  ],
  ['POST', /^\/alerts\/(\d+)\/dismiss$/, dismiss],
  ['GET', /^\/stats$/, getStats],
  ['POST', /^\/research$/, research],
  ['PUT', /^\/styles\/([^/]+)\/active$/, putActiveStyle],
  ['POST', /^\/styles\/([^/]+)\/learn$/, learnNow],
  ['GET', /^\/voice$/, getVoice],
  ['POST', /^\/voice\/design$/, designVoices],
  ['POST', /^\/voice\/pick\/(\d+)$/, pickVoice],
  ['GET', /^\/settings$/, (deps) => ok(readSettings(deps.db))],
  [
    'PUT',
    /^\/settings$/,
    withBody(SettingsSchema, (deps, settings) => {
      writeSettings(deps.db, settings);
      deps.settingsSaved(settings);
      return ok(settings);
    }),
  ],
];

// Path parameters, or null when one has a broken escape (%E0).
function decodeParams(match: RegExpExecArray): string[] | null {
  try {
    return match.slice(1).map(decodeURIComponent);
  } catch {
    return null;
  }
}

export async function handleRequest(request: ApiRequest, deps: ApiDeps): Promise<ApiResponse> {
  if (request.authorization !== `Bearer ${deps.token}`) {
    return error(401, 'missing or wrong token');
  }
  for (const [method, pattern, handler] of ROUTES) {
    const match = request.method === method ? pattern.exec(request.path) : null;
    const params = match ? decodeParams(match) : null;
    if (params) {
      return handler(deps, request.body, params);
    }
  }
  return error(404, `no route ${request.method} ${request.path}`);
}
