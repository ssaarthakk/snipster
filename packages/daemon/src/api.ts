// Routes of the daemon's local HTTP API. Pure request → response, so it is tested without a socket.
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { insertJob, listJobs } from '@snipster/core';
import { type CheckResult, CreateJobRequestSchema } from '@snipster/shared';

export type ApiDeps = {
  readonly db: DatabaseSync;
  readonly token: string;
  readonly checks: () => Promise<CheckResult[]>;
};

export type ApiRequest = {
  readonly method: string;
  readonly path: string;
  readonly authorization: string | undefined;
  readonly body: string;
};

type ApiResponse = { readonly status: number; readonly body: unknown };

const error = (status: number, message: string): ApiResponse => ({
  status,
  body: { error: message },
});

function createJob(body: string, deps: ApiDeps): ApiResponse {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return error(400, 'body is not valid JSON');
  }
  const parsed = CreateJobRequestSchema.safeParse(json);
  if (!parsed.success) {
    return error(400, parsed.error.issues.map((issue) => issue.message).join('; '));
  }
  return { status: 201, body: insertJob(deps.db, { id: randomUUID(), url: parsed.data.url }) };
}

export async function handleRequest(request: ApiRequest, deps: ApiDeps): Promise<ApiResponse> {
  if (request.authorization !== `Bearer ${deps.token}`) {
    return error(401, 'missing or wrong token');
  }
  const route = `${request.method} ${request.path}`;
  switch (route) {
    case 'GET /health':
      return { status: 200, body: { ok: true } };
    case 'GET /status':
      return { status: 200, body: { checks: await deps.checks() } };
    case 'GET /jobs':
      return { status: 200, body: { jobs: listJobs(deps.db) } };
    case 'POST /jobs':
      return createJob(request.body, deps);
    default:
      return error(404, `no route ${route}`);
  }
}
