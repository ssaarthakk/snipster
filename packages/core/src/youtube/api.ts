// YouTube Data API v3 over plain fetch (ADR-0008): authorized GETs, answers checked with Zod, and
// API errors turned into typed errors the poster acts on.
import { z } from 'zod';
import { QuotaExceededError, UploadLimitError, YouTubeError } from '../errors.ts';
import type { Http } from '../http.ts';

const API = 'https://www.googleapis.com/youtube/v3';

// The reason in YouTube's error body ({ error: { errors: [{ reason }] } }), when it has one.
async function errorReason(response: Response): Promise<{ reason: string | null; text: string }> {
  const text = await response.text();
  try {
    const body = JSON.parse(text) as {
      error?: { message?: string; errors?: { reason?: string }[] };
    };
    return { reason: body.error?.errors?.[0]?.reason ?? null, text: body.error?.message ?? text };
  } catch {
    return { reason: null, text };
  }
}

export async function apiError(response: Response, what: string): Promise<YouTubeError> {
  const { reason, text } = await errorReason(response);
  const message = `${what} failed (HTTP ${response.status}${reason ? `, ${reason}` : ''}): ${text}`;
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
    return new QuotaExceededError(message, reason);
  }
  if (reason === 'uploadLimitExceeded') {
    return new UploadLimitError(message, reason);
  }
  return new YouTubeError(message, reason);
}

type Call<T> = {
  readonly path: string;
  readonly params: Record<string, string>;
  // One item of the answer's `items` list (YouTube omits the list when it is empty).
  readonly item: z.ZodType<T>;
};

export async function getItems<T>(http: Http, token: string, call: Call<T>): Promise<T[]> {
  const url = `${API}/${call.path}?${new URLSearchParams(call.params)}`;
  const response = await http(url, { headers: { authorization: `Bearer ${token}` } });
  if (!response.ok) {
    throw await apiError(response, `YouTube ${call.path}`);
  }
  const schema = z.object({ items: z.array(call.item).default([]) });
  return schema.parse(await response.json()).items;
}
