// The Stats screen (product-plan §12, Phase 8): published Shorts with their first-week numbers and
// winner/loser label, each niche's style versions with how their Shorts did, rollback, Learn now.
import type { DatabaseSync } from 'node:sqlite';
import {
  jobStyleVersions,
  labelPosts,
  listPostStats,
  listPosts,
  listStyleVersions,
  setActiveStyle,
} from '@snipster/core';
import {
  ActiveStyleRequestSchema,
  MIN_TO_LEARN,
  type StatsResponse,
  type StatsRow,
  type VersionSummary,
} from '@snipster/shared';
import { error, type Handler, ok, withBody } from './api-http.ts';
import { finalPosts } from './learn-data.ts';
import { readProfile } from './style.ts';

function statsRows(db: DatabaseSync, niches: readonly string[]): StatsRow[] {
  const stats = listPostStats(db);
  const versions = jobStyleVersions(db);
  const labels = new Map(
    niches.flatMap((niche) => labelPosts(finalPosts(db, niche)).map((l) => [l.post.id, l.label])),
  );
  return listPosts(db).flatMap((post) =>
    post.state === 'published' && post.videoId
      ? [
          {
            postId: post.id,
            niche: post.niche,
            title: post.title,
            slotAt: post.slotAt,
            videoId: post.videoId,
            styleVersion: versions.get(post.jobId) ?? null,
            stats: stats.get(post.id) ?? null,
            label: labels.get(post.id) ?? null,
          },
        ]
      : [],
  );
}

const average = (values: readonly number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

// Each niche's learned versions (newest first), then the checked-in profile it started from.
async function versionSummaries(db: DatabaseSync, niches: readonly string[], rows: StatsRow[]) {
  const learned = listStyleVersions(db);
  const summaries: VersionSummary[] = [];
  for (const niche of niches) {
    const results = (id: string | null) => {
      const finals = rows.filter(
        (r) => r.niche === niche && r.styleVersion === id && r.stats?.final,
      );
      return {
        shorts: finals.length,
        avgViewPct: average(finals.map((r) => r.stats?.avgViewPct ?? 0)),
      };
    };
    const mine = learned.filter((v) => v.niche === niche);
    const { notes } = await readProfile(niche);
    summaries.push(
      ...mine.map((v) => ({
        id: v.id,
        niche,
        createdAt: v.createdAt,
        basedOn: v.basedOn,
        active: v.active,
        notes: v.profile.notes,
        ...results(v.id),
      })),
      {
        id: null,
        niche,
        createdAt: null,
        basedOn: 0,
        active: !mine.some((v) => v.active),
        notes,
        ...results(null),
      },
    );
  }
  return summaries;
}

export const getStats: Handler = async (deps) => {
  const niches = deps.niches();
  const rows = statsRows(deps.db, niches);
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
