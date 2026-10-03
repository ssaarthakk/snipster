// What the learner and the Stats screen read about posted Shorts (Phase 8): a niche's published
// Shorts with final stats, and for the learner each one's words, hook and design reason from its
// job folder.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  edlFile,
  getJob,
  getSource,
  intentFile,
  type LearnShort,
  listPostStats,
  listPosts,
  readJson,
} from '@snipster/core';
import {
  EdlIntentSchema,
  type Job,
  type Label,
  type Post,
  type PostStats,
  RenderEdlSchema,
} from '@snipster/shared';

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
