// Settings › Storage: freeing disk space by hand. The videos of Shorts already public on YouTube
// (their thumbnail, edit and stats stay, so Review and learning keep working), and job folders no
// job uses any more (left by old or deleted runs). The eval's and the style references' folders are
// never touched.
import { existsSync } from 'node:fs';
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { cleanFile, listJobs, listPosts, shortFile } from '@snipster/core';
import type { Storage } from '@snipster/shared';
import { type ApiDeps, type Handler, ok } from './api-http.ts';
import { NOT_APP_JOBS } from './paths.ts';

async function sizeOf(path: string): Promise<number> {
  const info = await stat(path);
  if (!info.isDirectory()) {
    return info.size;
  }
  const entries = await readdir(path);
  const sizes = await Promise.all(entries.map((name) => sizeOf(join(path, name))));
  return sizes.reduce((sum, n) => sum + n, 0);
}

// The video files of Shorts that are public on YouTube and still on disk, with their clean copies
// (16e: a compilation can't use that Short any more).
function publishedVideos(deps: ApiDeps): string[] {
  const jobs = new Map(listJobs(deps.db).map((j) => [j.id, j]));
  return listPosts(deps.db)
    .filter((p) => p.state === 'published')
    .flatMap((p) => {
      const job = jobs.get(p.jobId);
      const dir = job ? join(deps.jobsDir(), deps.jobFolder(job.url)) : null;
      return dir ? [shortFile(p.nn), cleanFile(p.nn)].map((file) => join(dir, file)) : [];
    })
    .filter((path) => existsSync(path));
}

// Folders in the jobs directory that belong to no job.
async function leftoverFolders(deps: ApiDeps): Promise<string[]> {
  if (!existsSync(deps.jobsDir())) {
    return [];
  }
  const used = new Set([...NOT_APP_JOBS, ...listJobs(deps.db).map((j) => deps.jobFolder(j.url))]);
  const entries = await readdir(deps.jobsDir(), { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !used.has(e.name))
    .map((e) => join(deps.jobsDir(), e.name));
}

async function measure(paths: readonly string[]) {
  const sizes = await Promise.all(paths.map(sizeOf));
  return { count: paths.length, bytes: sizes.reduce((sum, n) => sum + n, 0) };
}

async function remove(paths: readonly string[]): Promise<number> {
  const { bytes } = await measure(paths);
  await Promise.all(paths.map((path) => rm(path, { recursive: true, force: true })));
  return bytes;
}

export const getStorage: Handler = async (deps) => {
  const body: Storage = {
    published: await measure(publishedVideos(deps)),
    leftovers: await measure(await leftoverFolders(deps)),
  };
  return ok(body);
};

export const freePublished: Handler = async (deps) =>
  ok({ freedBytes: await remove(publishedVideos(deps)) });

export const freeLeftovers: Handler = async (deps) =>
  ok({ freedBytes: await remove(await leftoverFolders(deps)) });
