import { openDb } from '@snipster/core';
import type { CheckResult } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { type ApiRequest, handleRequest } from './api.ts';

const checks: CheckResult[] = [{ name: 'ffmpeg', ok: true, required: true, detail: '8.1.2' }];
const deps = () => ({
  db: openDb(':memory:'),
  token: 'secret-token-123456',
  checks: async () => checks,
});
const request = (overrides: Partial<ApiRequest> = {}): ApiRequest => ({
  method: 'GET',
  path: '/status',
  authorization: 'Bearer secret-token-123456',
  body: '',
  ...overrides,
});

describe('handleRequest', () => {
  it('rejects requests without the right token', async () => {
    expect((await handleRequest(request({ authorization: undefined }), deps())).status).toBe(401);
    expect((await handleRequest(request({ authorization: 'Bearer nope' }), deps())).status).toBe(
      401,
    );
  });

  it('returns the startup checks', async () => {
    expect(await handleRequest(request(), deps())).toEqual({ status: 200, body: { checks } });
  });

  it('creates a pending job and lists it', async () => {
    const d = deps();
    const created = await handleRequest(
      request({ method: 'POST', path: '/jobs', body: '{"url":" https://youtu.be/x "}' }),
      d,
    );
    expect(created).toMatchObject({
      status: 201,
      body: { url: 'https://youtu.be/x', status: 'pending' },
    });
    const listed = await handleRequest(request({ path: '/jobs' }), d);
    expect(listed.body).toMatchObject({ jobs: [{ url: 'https://youtu.be/x' }] });
  });

  it('rejects a job without a url, or a body that is not JSON', async () => {
    const empty = await handleRequest(
      request({ method: 'POST', path: '/jobs', body: '{"url":""}' }),
      deps(),
    );
    const garbage = await handleRequest(
      request({ method: 'POST', path: '/jobs', body: 'url=x' }),
      deps(),
    );
    expect(empty.status).toBe(400);
    expect(garbage).toEqual({ status: 400, body: { error: 'body is not valid JSON' } });
  });

  it('answers unknown routes with 404', async () => {
    expect((await handleRequest(request({ path: '/nope' }), deps())).status).toBe(404);
  });
});
