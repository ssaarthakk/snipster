// The Stats screen (product-plan §12, Phase 8): published Shorts with their first-week numbers,
// winner/loser label and the safety check's call, each niche's style versions with how their Shorts did, rollback, Learn now.
import { setActiveStyle } from '@snipster/core';
import { ActiveStyleRequestSchema, MIN_TO_LEARN, type StatsResponse } from '@snipster/shared';
import { error, type Handler, ok, withBody } from './api-http.ts';
import { jobDirIn } from './cleanup.ts';
import { finalPosts, postGates, statsRows, versionSummaries } from './learn-data.ts';

export const getStats: Handler = async (deps) => {
  const niches = deps.niches();
  const gates = await postGates(deps.db, (job) => jobDirIn(deps, job));
  const rows = statsRows(deps.db, niches, gates);
  const body: StatsResponse = {
    rows,
    versions: await versionSummaries(deps.db, niches, rows),
  };
  return ok(body);
};

export const putActiveStyle: Handler = withBody(
  ActiveStyleRequestSchema,
  (deps, { versionId }, [niche = '']) =>
    setActiveStyle(deps.db, niche, versionId) ? ok(null, 204) : error(404, 'unknown style version'),
);

export const learnNow: Handler = (deps, _body, [niche = '']) => {
  const finals = finalPosts(deps.db, niche).length;
  if (finals < MIN_TO_LEARN) {
    return error(
      409,
      `${niche} needs ${MIN_TO_LEARN} Shorts with final stats to learn (has ${finals})`,
    );
  }
  deps.learn(niche);
  return ok(null, 202);
};
