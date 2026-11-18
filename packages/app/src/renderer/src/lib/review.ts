// The Review screen's pure parts: which tab a Short is in, and when it would post if approved.
import { autoPosts, type Clip, type Post } from '@snipster/shared';
import { dayLabel, timeOf } from './dates.ts';
import { needsReview } from './needs-you.ts';

export type Tab = 'review' | 'approved' | 'rejected';

// Approved: by you, or by the safety check (scheduled, or waiting for a slot).
export function inTab(clip: Pick<Clip, 'decision' | 'post' | 'gate'>, tab: Tab): boolean {
  if (tab === 'review') {
    return needsReview(clip);
  }
  if (tab === 'approved') {
    return (
      clip.decision === 'approved' ||
      (clip.decision === null && (clip.post !== null || autoPosts(clip.gate)))
    );
  }
  return clip.decision === 'rejected';
}

// Will go up but isn't on YouTube yet: waiting for a slot, or scheduled and not uploaded.
export const notUploaded = (clip: Pick<Clip, 'post' | 'postable'>) =>
  clip.postable &&
  (clip.post === null || clip.post.state === 'scheduled' || clip.post.state === 'uploading');

// Approved › "Schedule": a Short that posts to YouTube, has no live post (none yet, or you
// cancelled it), and isn't rejected.
export const canSchedule = (clip: Pick<Clip, 'post' | 'postable' | 'decision'>) =>
  clip.postable &&
  clip.decision !== 'rejected' &&
  (clip.post === null || clip.post.state === 'cancelled');

// As the poster plans (core/posting/plan.ts): today's and tomorrow's posting times, at least 15 min
// ahead (time to upload), that the channel has no post in yet.
const LEAD_MS = 15 * 60_000;
const DAYS = 2;

// Today's and tomorrow's posting times, in time order (ms).
function slotTimes(slots: readonly string[], now: Date): number[] {
  const days = Array.from({ length: DAYS }, (_, day) => day);
  return days
    .flatMap((day) =>
      slots.map((slot) => {
        const [hours = 0, minutes = 0] = slot.split(':').map(Number);
        return new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hours, minutes);
      }),
    )
    .map((d) => d.getTime())
    .sort((a, b) => a - b);
}

type SlotPost = Pick<Post, 'niche' | 'slotAt' | 'state'>;

export function nextSlot(
  niche: string,
  posts: readonly SlotPost[],
  slots: readonly string[],
  now: Date,
): string | null {
  const taken = new Set(
    posts
      .filter((p) => p.niche === niche && p.state !== 'cancelled' && p.state !== 'failed')
      .map((p) => Date.parse(p.slotAt)),
  );
  const times = slotTimes(slots, now);
  const free = times.find((t) => t >= now.getTime() + LEAD_MS && !taken.has(t));
  return free === undefined ? null : new Date(free).toISOString();
}

export function postsText(slot: string | null, channel: string, now: Date): string {
  if (!slot) {
    return `If approved, posts on ${channel} once a slot frees up (the next two days are full)`;
  }
  const day = dayLabel(slot, now);
  const when = day === 'Today' || day === 'Tomorrow' ? day.toLowerCase() : `on ${day}`;
  return `If approved, posts ${when} at ${timeOf(slot)} on ${channel}`;
}

const two = (n: number) => String(n).padStart(2, '0');

// 48 → "0:48", 13330 → "3:42:10".
export function clock(seconds: number): string {
  const s = Math.floor(seconds);
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  return h ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}
