import type { Clip, PostState } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { canSchedule, clock, inTab, nextSlot, notUploaded, postsText } from './review.ts';

const local = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute);
const SLOTS = ['02:30', '06:30', '21:30'];

const taken = (at: Date, niche = 'streamers', state: PostState = 'scheduled') => ({
  niche,
  slotAt: at.toISOString(),
  state,
});

describe('nextSlot', () => {
  it('is the first posting time today or tomorrow far enough ahead', () => {
    expect(nextSlot('streamers', [], SLOTS, local(4, 15))).toBe(local(4, 21, 30).toISOString());
    // 15 minutes are needed to upload it first.
    expect(nextSlot('streamers', [], SLOTS, local(4, 21, 20))).toBe(local(5, 2, 30).toISOString());
  });

  it('skips the channel’s taken slots, but not the other channel’s or cancelled ones', () => {
    const posts = [
      taken(local(4, 21, 30)),
      taken(local(5, 2, 30), 'vtubers'),
      taken(local(5, 2, 30), 'streamers', 'cancelled'),
    ];
    expect(nextSlot('streamers', posts, SLOTS, local(4, 15))).toBe(local(5, 2, 30).toISOString());
  });

  it('is null when today and tomorrow are full', () => {
    const posts = [21.5, 26.5, 30.5, 45.5].map((h) =>
      taken(new Date(local(4, 0).getTime() + h * 3_600_000)),
    );
    expect(nextSlot('streamers', posts, SLOTS, local(4, 15))).toBeNull();
  });
});

describe('postsText', () => {
  it('says when and where an approved Short would go public', () => {
    const now = local(4, 15);
    expect(postsText(local(5, 2, 30).toISOString(), 'Streamer Peaks', now)).toBe(
      'If approved, posts tomorrow at 02:30 on Streamer Peaks',
    );
    expect(postsText(local(4, 21, 30).toISOString(), 'VTuber Peaks', now)).toBe(
      'If approved, posts today at 21:30 on VTuber Peaks',
    );
    expect(postsText(null, 'VTuber Peaks', now)).toBe(
      'If approved, posts on VTuber Peaks once a slot frees up (the next two days are full)',
    );
  });
});

describe('clock', () => {
  it('shows hours only when there are any', () => {
    expect(clock(48)).toBe('0:48');
    expect(clock(13330)).toBe('3:42:10');
  });
});

describe('inTab', () => {
  const clip = (decision: Clip['decision'], post: Clip['post'], gate: Clip['gate'] = 'held') => ({
    decision,
    post,
    gate,
  });
  const scheduled = { slotAt: '2026-10-05T16:00:00Z', state: 'scheduled' as const };

  it('counts a Short the safety check let through as approved', () => {
    expect(inTab(clip(null, scheduled), 'approved')).toBe(true);
    expect(inTab(clip(null, scheduled), 'review')).toBe(false);
    expect(inTab(clip(null, null), 'review')).toBe(true);
    expect(inTab(clip('rejected', null), 'rejected')).toBe(true);
    expect(inTab(clip('approved', null), 'approved')).toBe(true);
  });

  it('puts a cleared Short waiting for a slot under Approved, not To review', () => {
    expect(inTab(clip(null, null, 'cleared'), 'approved')).toBe(true);
    expect(inTab(clip(null, null, 'extra'), 'review')).toBe(false);
  });
});

describe('notUploaded', () => {
  const at = '2026-10-05T16:00:00Z';
  const clip = (post: Clip['post'], postable = true) => ({ post, postable });

  it('is a postable Short waiting for a slot or scheduled but not on YouTube yet', () => {
    expect(notUploaded(clip(null))).toBe(true);
    expect(notUploaded(clip({ slotAt: at, state: 'scheduled' }))).toBe(true);
    expect(notUploaded(clip({ slotAt: at, state: 'uploading' }))).toBe(true);
  });

  it('leaves out uploaded Shorts and ones whose source never posts', () => {
    expect(notUploaded(clip({ slotAt: at, state: 'uploaded' }))).toBe(false);
    expect(notUploaded(clip({ slotAt: at, state: 'published' }))).toBe(false);
    expect(notUploaded(clip(null, false))).toBe(false);
  });
});

describe('canSchedule', () => {
  const at = '2026-10-05T16:00:00Z';
  const clip = (post: Clip['post'], over: Partial<Pick<Clip, 'postable' | 'decision'>> = {}) => ({
    post,
    postable: true,
    decision: null,
    ...over,
  });

  it('offers it for a Short waiting for a slot or one you cancelled', () => {
    expect(canSchedule(clip(null))).toBe(true);
    expect(canSchedule(clip({ slotAt: at, state: 'cancelled' }))).toBe(true);
  });

  it('hides it for a scheduled, rejected or Drive-only Short', () => {
    expect(canSchedule(clip({ slotAt: at, state: 'scheduled' }))).toBe(false);
    expect(canSchedule(clip(null, { decision: 'rejected' }))).toBe(false);
    expect(canSchedule(clip(null, { postable: false }))).toBe(false);
  });
});
