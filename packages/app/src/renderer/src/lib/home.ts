import type { Job } from '@snipster/shared';

const DAY_MS = 24 * 60 * 60_000;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// When a job finished: its last step's update.
export const finishedAt = (job: Job) =>
  Math.max(0, ...Object.values(job.stepStates).map((s) => new Date(s.updatedAt).getTime()));

// Home's subtitle: what Snipster made in the last 24 hours.
export function lastDay(
  jobs: readonly Job[],
  clips: readonly { readonly jobId: string }[],
  now: Date,
): string {
  const recent = new Set(
    jobs
      .filter((j) => j.status === 'done' && now.getTime() - finishedAt(j) < DAY_MS)
      .map((j) => j.id),
  );
  if (!recent.size) {
    return 'Nothing was clipped in the last day.';
  }
  const shorts = clips.filter((c) => recent.has(c.jobId)).length;
  return `In the last day Snipster clipped ${plural(recent.size, 'stream')} into ${plural(shorts, 'Short')}.`;
}
