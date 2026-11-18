// Shorts research (16g): the best Shorts for a search, read with a connected channel's YouTube login.
// One search costs ~102 quota units (counted in the ledger the poster reads), so each answer is kept
// for 30 minutes.
import { pacificDay, RESEARCH_UNITS, recordQuota, researchShorts } from '@snipster/core';
import type { ResearchQuery, ResearchShort } from '@snipster/shared';
import type { WebDeps } from './alerts.ts';
import { logins } from './source-videos.ts';

const CACHE_MS = 30 * 60_000;

export function createResearch(deps: WebDeps) {
  const cache = new Map<string, { at: number; shorts: ResearchShort[] }>();
  return async (query: ResearchQuery): Promise<ResearchShort[]> => {
    const key = JSON.stringify([query.q.toLowerCase(), query.window, query.top]);
    const now = deps.now();
    const hit = cache.get(key);
    if (hit && now.getTime() - hit.at < CACHE_MS) {
      return hit.shorts;
    }
    const token = await logins(deps).youtube();
    if (!token) {
      throw new Error('Connect a YouTube channel first: research reads YouTube with its login');
    }
    recordQuota(deps.db, pacificDay(now), { uploads: 0, units: RESEARCH_UNITS });
    const shorts = await researchShorts(deps.http, token, query, now);
    cache.set(key, { at: now.getTime(), shorts });
    return shorts;
  };
}
