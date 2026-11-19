// What the learner and the Stats screen read about posted Shorts (Phase 8): a niche's published
// Shorts with final stats, how each style version's Shorts did, and for the learner each one's
// words, hook and design reason from its job folder.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  edlFile,
  getJob,
  getSource,
  intentFile,
  jobStyleVersions,
  type LearnShort,
  labelPosts,
  latestShorts,
  listPostStats,
  listPosts,
  listStyleVersions,
  readJson,
} from '@snipster/core';
import {
  EdlIntentSchema,
  type Gate,
  gateOf,
  type HoldKind,
  type Job,
  type Label,
  type Post,
  type PostStats,
  RenderEdlSchema,
  type StatsRow,
  type VersionSummary,
} from '@snipster/shared';
import { readProfile } from './style.ts';

export type Finished = { readonly post: Post; readonly stats: PostStats };

export function finalPosts(db: DatabaseSync, niche: string): Finished[] {
  const stats = listPostStats(db);
  return listPosts(db).flatMap((post) => {
    const found = stats.get(post.id);
    return post.niche === niche && post.state === 'published' && found?.final
      ? [{ post, stats: found }]
      : [];
  });
}

type PostGate = {
  readonly gate: Gate | null;
  readonly heldFor: HoldKind[];
  readonly healed: boolean;
};
const noGate: PostGate = { gate: null, heldFor: [], healed: false };

// The safety check's call on each published Short ("jobId/nn"), from its job's judged.json (kept
// when the source files are freed).
export async function postGates(
  db: DatabaseSync,
  jobDir: (job: Job) => string,
): Promise<Map<string, PostGate>> {
  const jobIds = new Set(listPosts(db).flatMap((p) => (p.state === 'published' ? [p.jobId] : [])));
  const gates = new Map<string, PostGate>();
  for (const jobId of jobIds) {
    for (const short of (await latestShorts(jobDir(getJob(db, jobId)))) ?? []) {
      gates.set(`${jobId}/${short.nn}`, {
        gate: gateOf(short.judge),
        heldFor: [...new Set(short.judge?.failures.map((f) => f.kind))],
        healed: short.healed === true,
      });
    }
  }
  return gates;
}

export function statsRows(
  db: DatabaseSync,
  niches: readonly string[],
  gates: ReadonlyMap<string, PostGate> = new Map(),
): StatsRow[] {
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
            ...(gates.get(`${post.jobId}/${post.nn}`) ?? noGate),
          },
        ]
      : [],
  );
}

const average = (values: readonly number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

// Each niche's learned versions (newest first), then the checked-in profile it started from.
export async function versionSummaries(
  db: DatabaseSync,
  niches: readonly string[],
  rows: StatsRow[],
) {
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

const WhySchema = EdlIntentSchema.pick({ why: true });

type Labelled = Finished & { readonly label: Label };

// A Short whose files were deleted is left out.
async function learnShort(
  db: DatabaseSync,
  jobDir: (job: Job) => string,
  { post, stats, label }: Labelled,
): Promise<LearnShort | null> {
  const job = getJob(db, post.jobId);
  const dir = jobDir(job);
  const edlPath = join(dir, edlFile(post.nn));
  if (!existsSync(edlPath)) {
    return null;
  }
  const edl = await readJson(edlPath, RenderEdlSchema);
  const intentPath = join(dir, intentFile(post.nn));
  const intent = existsSync(intentPath) ? await readJson(intentPath, WhySchema) : null;
  const source = job.sourceId ? getSource(db, job.sourceId) : null;
  return {
    label,
    url: `https://www.youtube.com/shorts/${post.videoId ?? ''}`,
    title: post.title,
    creator: source?.name ?? 'an unknown creator',
    hookText: edl.hookText,
    transcript: edl.captions.map((word) => word.text).join(' '),
    lengthS: edl.durationS,
    why: intent?.why ?? '(not recorded)',
    stats,
  };
}

// In the given order.
export async function learnShorts(
  db: DatabaseSync,
  jobDir: (job: Job) => string,
  items: readonly Labelled[],
): Promise<LearnShort[]> {
  const shorts = await Promise.all(items.map((item) => learnShort(db, jobDir, item)));
  return shorts.filter((short) => short !== null);
}
