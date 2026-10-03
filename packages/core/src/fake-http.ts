// Test helper for code that calls an HTTP API (YouTube, Google OAuth, Twitch, RSS): answers from
// fixtures instead of the network (CLAUDE.md: never call the real APIs from tests). Each request is
// recorded; one nobody answers fails loudly.
import { readFileSync } from 'node:fs';
import type { Http } from './http.ts';

const FIXTURES = new URL('../../../fixtures/', import.meta.url);

export const fixture = (path: string) => readFileSync(new URL(path, FIXTURES), 'utf8');

export const reply = (body: string, status = 200, headers: Record<string, string> = {}) =>
  new Response(status === 204 || status === 308 ? null : body, { status, headers });

export const jsonFixture = (path: string, status = 200) =>
  reply(fixture(path), status, { 'content-type': 'application/json' });

export type Request = {
  readonly method: string;
  readonly url: URL;
  readonly headers: Headers;
  readonly body: string;
};

type Answer = (request: Request) => Response | undefined;

async function bodyText(init: RequestInit | undefined): Promise<string> {
  const body = init?.body;
  if (body === undefined || body === null) {
    return '';
  }
  return typeof body === 'string' || body instanceof URLSearchParams
    ? String(body)
    : new Response(body).text();
}

export function fakeHttp(answer: Answer) {
  const requests: Request[] = [];
  const http: Http = async (url, init) => {
    const request = {
      method: init?.method ?? 'GET',
      url: new URL(url),
      headers: new Headers(init?.headers),
      body: await bodyText(init),
    };
    requests.push(request);
    const response = answer(request);
    if (!response) {
      throw new Error(`No fixture for ${request.method} ${url}`);
    }
    return response;
  };
  return { http, requests };
}
