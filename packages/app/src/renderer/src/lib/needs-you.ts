// Home's "Needs you" list: the few things Snipster can't do on its own.
import { autoPosts, type Channel, type Clip, type Job, type Post } from '@snipster/shared';
import { stepLabel } from './phases.ts';

export type NeedsYouRow = {
  readonly kind: 'review' | 'reconnect' | 'studio' | 'failed';
  // The niche, post or job the row's button acts on.
  readonly id: string;
  readonly title: string;
  readonly detail: string;
};

// A Short waits for you until you decide on it, unless the safety check cleared it (it posts on its
// own) or it was already scheduled.
export const needsReview = (clip: Pick<Clip, 'decision' | 'post' | 'gate'>) =>
  clip.decision === null && clip.post === null && !autoPosts(clip.gate);

function reviewRow(clips: readonly Clip[]): NeedsYouRow[] {
  const waiting = clips.filter(needsReview);
  if (!waiting.length) {
    return [];
  }
  const minutes = Math.max(1, Math.round(waiting.reduce((s, c) => s + c.durationS, 0) / 60));
  const held = waiting.filter((c) => c.gate === 'held').length;
  const heldText = held ? ` ${held} ${held === 1 ? 'was' : 'were'} held by the safety check.` : '';
  const shorts = waiting.length === 1 ? 'Short' : 'Shorts';
  return [
    {
      kind: 'review',
      id: 'review',
      title: `${waiting.length} ${shorts} to review`,
      detail: `About ${minutes} min.${heldText}`,
    },
  ];
}

function failedRow(job: Job, sourceName: (id: string | null) => string): NeedsYouRow {
  const failed = Object.entries(job.stepStates).find(([, s]) => s.status === 'failed');
  return {
    kind: 'failed',
    id: job.id,
    title: `${sourceName(job.sourceId)} job failed${failed ? ` at ${stepLabel(failed[0])}` : ''}`,
    detail: failed?.[1].error ?? 'See the Queue for its log.',
  };
}

export function needsYou({
  clips,
  channels,
  posts,
  jobs,
  sourceName,
}: {
  readonly clips: readonly Clip[];
  readonly channels: readonly Channel[];
  readonly posts: readonly Post[];
  readonly jobs: readonly Job[];
  readonly sourceName: (id: string | null) => string;
}): NeedsYouRow[] {
  return [
    ...reviewRow(clips),
    ...channels
      .filter((c) => c.status === 'needs_reconnect')
      .map((c) => ({
        kind: 'reconnect' as const,
        id: c.niche,
        title: `${c.title} needs reconnect`,
        detail: 'Uploads and stats for this channel are on hold until you sign in again.',
      })),
    ...posts
      .filter((p) => p.state === 'manual')
      .map((p) => ({
        kind: 'studio' as const,
        id: p.id,
        title: 'A Short needs publishing in YouTube Studio',
        detail: p.title,
      })),
    ...jobs.filter((j) => j.status === 'failed').map((j) => failedRow(j, sourceName)),
  ];
}
