// The first narration lines of a channel's latest posts (16h): the design prompt shows them, so a
// new Short opens differently. A post whose files are gone, or that has no narration, is skipped.
import { existsSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { finalIntent, getJob, intentPath, jobExists, listPosts } from '@snipster/core';

const LATEST = 10;

export async function recentOpeners(
  db: DatabaseSync,
  niche: string,
  jobDir: (url: string) => string,
): Promise<string[]> {
  const posts = listPosts(db)
    .filter(
      (p) =>
        p.niche === niche &&
        p.state !== 'failed' &&
        p.state !== 'cancelled' &&
        jobExists(db, p.jobId),
    )
    .sort((a, b) => b.slotAt.localeCompare(a.slotAt));
  const openers: string[] = [];
  for (const post of posts) {
    if (openers.length >= LATEST) {
      break;
    }
    const dir = jobDir(getJob(db, post.jobId).url);
    if (!existsSync(intentPath(dir, post.nn))) {
      continue;
    }
    const { narration } = await finalIntent(dir, post.nn);
    const first = narration.find((l) => l.at === 'start') ?? narration[0];
    if (first) {
      openers.push(first.text);
    }
  }
  return openers;
}
