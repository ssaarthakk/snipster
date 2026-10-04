import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jobIdFor, resourcePath } from '@snipster/core';

// The worker's sources: in the repo, or in the installed app's resources (core resources.ts).
export const workerDir = resourcePath('worker');

export const dataDir = () =>
  process.env.SNIPSTER_HOME ?? join(process.env.LOCALAPPDATA ?? homedir(), 'Snipster');

// yt-dlp updates itself with -U, so it lives where it can be written: installed (Phase 12), the
// copy first-run setup puts in the data folder; developing, a yt-dlp.exe in the repo root
// (gitignored) wins over one on PATH.
const repoYtDlp = fileURLToPath(new URL('../../../yt-dlp.exe', import.meta.url));
export const ytDlp = process.env.SNIPSTER_RESOURCES
  ? join(dataDir(), 'bin', 'yt-dlp.exe')
  : existsSync(repoYtDlp)
    ? repoYtDlp
    : 'yt-dlp';

// Same source, same folder: reruns reuse every cached step.
export const jobDirOf = (source: string) => join(dataDir(), 'jobs', jobIdFor(source));

// The eval's own folder for a video (Phase 10): it downloads the whole video, while an app job of
// the same video downloads only sections, and the two must not read each other's files.
export const evalJobDirOf = (source: string) => join(dataDir(), 'jobs', 'eval', jobIdFor(source));

// The style references' cached mini jobs (Phase 11): apart from the app's jobs, so Settings ›
// Storage never takes them for leftovers (re-downloading them trips YouTube's bot check).
export const refJobDirOf = (source: string) => join(dataDir(), 'jobs', 'refs', jobIdFor(source));
