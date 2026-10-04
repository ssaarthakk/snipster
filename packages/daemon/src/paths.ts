import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jobIdFor } from '@snipster/core';

// Snipster runs from the repo (no installer), so the worker is found relative to this file.
export const workerDir = fileURLToPath(new URL('../../../worker', import.meta.url));

// A yt-dlp.exe in the repo root (gitignored) wins over one on PATH; it updates itself with -U.
const repoYtDlp = fileURLToPath(new URL('../../../yt-dlp.exe', import.meta.url));
export const ytDlp = existsSync(repoYtDlp) ? repoYtDlp : 'yt-dlp';

export const dataDir = () =>
  process.env.SNIPSTER_HOME ?? join(process.env.LOCALAPPDATA ?? homedir(), 'Snipster');

// Same source, same folder: reruns reuse every cached step.
export const jobDirOf = (source: string) => join(dataDir(), 'jobs', jobIdFor(source));

// The eval's own folder for a video (Phase 10): it downloads the whole video, while an app job of
// the same video downloads only sections, and the two must not read each other's files.
export const evalJobDirOf = (source: string) => join(dataDir(), 'jobs', 'eval', jobIdFor(source));

// The style references' cached mini jobs (Phase 11): apart from the app's jobs, so Settings ›
// Storage never takes them for leftovers (re-downloading them trips YouTube's bot check).
export const refJobDirOf = (source: string) => join(dataDir(), 'jobs', 'refs', jobIdFor(source));
