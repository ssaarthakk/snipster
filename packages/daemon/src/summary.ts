// The daemon's own alerts (product-plan §10 Notifications): a daily summary in the evening, a job
// that failed, and a drive running out of space. The texts are pure; the ticks raise them.
import { statfs } from 'node:fs/promises';
import { CLAUDE_LOGIN, inWindow, kickVod, lastAlertAt, listPosts, localDate } from '@snipster/core';
import type { Job, Post } from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';
import { gatherShorts } from './posting-data.ts';

const DAY_MS = 24 * 60 * 60_000;
// A long stream's source video and audio take 15–20 GB.
const LOW_DISK_BYTES = 20e9;
// The summary comes once a day, after this local time.
const SUMMARY_AT = '21:00';

const UPCOMING: readonly Post['state'][] = ['scheduled', 'uploading', 'uploaded'];

type Summary = { readonly posts: readonly Post[]; readonly held: number; readonly now: Date };

export function summaryText({ posts, held, now }: Summary): string {
  const at = (p: Post) => Date.parse(p.slotAt) - now.getTime();
  const today = posts.filter((p) => at(p) <= 0 && at(p) > -DAY_MS);
  const published = today.filter((p) => p.state === 'published').length;
  const failed = today.filter((p) => p.state === 'failed').length;
  const next = posts.filter(
    (p) => UPCOMING.includes(p.state) && at(p) > 0 && at(p) <= DAY_MS,
  ).length;
  const done = [published ? `${published} published` : '', failed ? `${failed} failed` : ''];
  const lines = [
    `Today: ${done.filter(Boolean).join(', ') || 'nothing published'}.`,
    `Next 24 hours: ${next ? `${next} scheduled` : 'nothing scheduled'}.`,
  ];
  if (held) {
    lines.push(`${held} held ${held === 1 ? 'Short waits' : 'Shorts wait'} for you in Clips.`);
  }
  return lines.join(' ');
}

// A failed download already updated yt-dlp and tried again (core/ytdlp.ts), and Kick breaks its
// extractor often (yt-dlp #14444, #17917): only a new yt-dlp release fixes it.
export function failedJobMessage(job: Job): string {
  const [step, failed] =
    Object.entries(job.stepStates).find(([, s]) => s.status === 'failed' && s.error) ?? [];
  const error = failed?.error ?? 'unknown error';
  if (kickVod(job.url) && step?.startsWith('fetch')) {
    return `Kick download failed (${error}). yt-dlp’s Kick support breaks often and Snipster already tried its newest build: retry from Queue in a day or two, once yt-dlp ships a fix.`;
  }
  return `Clipping ${job.url} failed: ${error}. Retry it from Queue.`;
}

// A job waiting because Claude Code is logged out (not the usage limit): it retries every 30 min,
// but only you can log in again.
export function claudeLoginMessage(job: Job): string | null {
  const loggedOut = Object.values(job.stepStates).some(
    (s) => s.status === 'waiting_for_quota' && s.error?.startsWith(CLAUDE_LOGIN),
  );
  return loggedOut
    ? 'Claude Code is logged out, so clipping waits. Open a terminal, run `claude` and log in; jobs go on by themselves within 30 min.'
    : null;
}

export function lowDiskMessage(freeBytes: number): string | null {
  if (freeBytes >= LOW_DISK_BYTES) {
    return null;
  }
  const gb = Math.round(freeBytes / 1e9);
  return `Only ${gb} GB free on the drive with Snipster’s jobs; a long stream needs 15–20 GB. Free space from Queue.`;
}

type SummaryDeps = Notify & { readonly jobDir: (job: Job) => string; readonly tz: string };

// Once a day, in the evening.
export async function summaryTick(deps: SummaryDeps): Promise<void> {
  const now = deps.now();
  const last = lastAlertAt(deps.db, 'summary');
  const sameDay = (iso: string) =>
    JSON.stringify(localDate(new Date(iso), deps.tz)) === JSON.stringify(localDate(now, deps.tz));
  if (!inWindow(now, SUMMARY_AT, '23:59', deps.tz) || (last && sameDay(last))) {
    return;
  }
  const posts = listPosts(deps.db);
  const posted = new Set(posts.map((p) => `${p.jobId}/${p.nn}`));
  const shorts = [...(await gatherShorts(deps.db, deps.jobDir)).values()];
  const held = shorts.filter(
    (s) => s.gate === 'held' && s.decision === null && !posted.has(`${s.jobId}/${s.nn}`),
  ).length;
  raise(deps, 'summary', summaryText({ posts, held, now }));
}

export async function diskTick(deps: Notify, dir: string): Promise<void> {
  const stats = await statfs(dir);
  const message = lowDiskMessage(stats.bavail * stats.bsize);
  if (message) {
    raise(deps, 'disk', message);
  }
}
