// The API tests' shared setup: a daemon API over an in-memory database and a temporary jobs folder.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '@snipster/core';
import { type CheckResult, SETUP_READY, type SetupState } from '@snipster/shared';
import { afterEach, beforeEach } from 'vitest';
import { type ApiDeps, type ApiRequest, handleRequest } from './api.ts';
import { createVoiceDesigner } from './voice.ts';

export const checks: CheckResult[] = [
  { name: 'ffmpeg', ok: true, required: true, detail: '8.1.2' },
];

let root = '';
// The jobs folder of the running test.
export const jobsRoot = () => root;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'snipster-api-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

export const deps = () => {
  const woken: string[] = [];
  const cancelled: string[] = [];
  const started: string[] = [];
  const saved: boolean[] = [];
  const healed: string[] = [];
  const setupControl: { state: SetupState; retries: number } = {
    state: SETUP_READY,
    retries: 0,
  };
  const d: ApiDeps = {
    db: openDb(':memory:'),
    token: 'secret-token-123456',
    checks: async () => checks,
    niches: () => ['streamers', 'vtubers'],
    jobFolder: (url) => `folder-${url.split('/').at(-1)}`,
    jobsDir: () => root,
    grabFrame: async (url, atS) => Buffer.from(`frame of ${url} at ${atS}`),
    wake: () => woken.push('wake'),
    cancel: (jobId) => cancelled.push(jobId),
    startNow: (jobId) => started.push(jobId),
    connect: async (niche) => `https://accounts.google.com/x?niche=${niche}`,
    connectDrive: async () => 'https://accounts.google.com/x?drive',
    settingsSaved: (settings) => saved.push(settings.startAtLogin),
    learn: () => {},
    heal: (job, nn) => healed.push(`${job.id}/${nn}`),
    refix: (job, nn, intent) =>
      healed.push(`${job.id}/${nn}: ${intent.hookText} ${JSON.stringify(intent.segments)}`),
    healing: () => false,
    research: async () => [],
    setup: {
      state: () => setupControl.state,
      retry: () => {
        setupControl.retries += 1;
      },
    },
    waiting: async () => ({}),
    scheduleShort: async () => null,
    scheduleWaiting: async () => 0,
    // The data folder is the test's jobs folder; ComfyUI and the worker never run here.
    voice: createVoiceDesigner({
      dataDir: root,
      ctx: {
        run: async () => ({ code: 0, stdout: '', stderr: '' }),
        workerDir: '',
        ytDlp: '',
        log: () => {},
      },
      comfy: { url: 'http://127.0.0.1:8388', start: async () => async () => undefined },
      busy: () => true,
    }),
  };
  return Object.assign(d, { woken, cancelled, started, saved, healed, setupControl });
};

export const request = (overrides: Partial<ApiRequest> = {}): ApiRequest => ({
  method: 'GET',
  path: '/status',
  authorization: 'Bearer secret-token-123456',
  body: '',
  ...overrides,
});
export const call = (d: ApiDeps, method: string, path: string, body?: unknown) =>
  handleRequest(request({ method, path, body: body === undefined ? '' : JSON.stringify(body) }), d);

export const caseoh = {
  name: 'CaseOh',
  channelUrl: 'https://www.twitch.tv/caseoh_',
  niche: 'streamers',
  allowed: true,
  post: true,
  cam: { x: 0, y: 0.14, w: 0.2, h: 0.25 },
};
export const addSource = async (d: ApiDeps, overrides = {}) =>
  (await call(d, 'POST', '/sources', { ...caseoh, ...overrides })).body as { id: string };

// A finished job folder with two Shorts: 01 posted by the gate, 02 held for its ending.
export async function finishedJob(d: ApiDeps, url: string) {
  const shorts = join(root, d.jobFolder(url), 'shorts');
  await mkdir(shorts, { recursive: true });
  const judge = (failures: object[]) => ({
    failures,
    summary: 's',
    verdict: failures.length ? 'hold' : 'post',
  });
  const entry = (nn: string, failures: object[]) => ({
    nn,
    candidateId: `c${nn}`,
    error: null,
    durationS: 21.5,
    title: `Short ${nn}`,
    judge: judge(failures),
  });
  await writeFile(
    join(shorts, 'judged.json'),
    JSON.stringify({
      shorts: [
        entry('01', []),
        entry('02', [{ kind: 'ending', detail: 'cut off' }]),
        { nn: '03', candidateId: 'c03', error: 'dropped in review: broken' },
      ],
    }),
  );
}
