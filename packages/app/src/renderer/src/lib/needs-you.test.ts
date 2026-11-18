import type { Channel, Clip, Job, Post } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { needsReview, needsYou } from './needs-you.ts';

const clip = (overrides: Partial<Clip> = {}): Clip => ({
  jobId: 'j1',
  folder: 'f1',
  nn: '01',
  title: 'A Short',
  durationS: 45,
  sourceName: 'CaseOh',
  niche: 'streamers',
  momentAtS: null,
  streamTitle: null,
  videoDeleted: false,
  gate: 'held',
  failures: [],
  decision: null,
  hookText: null,
  hookOptions: [],
  healing: false,
  post: null,
  driveLink: null,
  postable: true,
  ...overrides,
});

const channel = (overrides: Partial<Channel> = {}): Channel => ({
  niche: 'streamers',
  channelId: 'UC1',
  title: 'Streamer Peaks',
  status: 'connected',
  pausedUntil: null,
  ...overrides,
});

const post = (overrides: Partial<Post> = {}): Post => ({
  id: 'p1',
  jobId: 'j1',
  nn: '01',
  niche: 'vtubers',
  slotAt: '2026-10-05T16:00:00Z',
  state: 'scheduled',
  title: 'Pekora Speedruns Her Own Birthday',
  videoId: 'abc',
  ref: 'r1',
  error: null,
  attempts: 0,
  isShort: null,
  ...overrides,
});

const job = (overrides: Partial<Job> = {}): Job => ({
  id: 'j2',
  url: 'https://www.twitch.tv/videos/1',
  sourceId: 's1',
  status: 'done',
  freedAt: null,
  createdAt: '2026-10-04T03:00:00Z',
  stepStates: {},
  ...overrides,
});

const none = { clips: [], channels: [], posts: [], jobs: [], sourceName: () => 'CaseOh' };

describe('needsReview', () => {
  it('is a held Short nobody decided on that isn’t already scheduled', () => {
    expect(needsReview(clip())).toBe(true);
    expect(needsReview(clip({ gate: null }))).toBe(true);
    expect(needsReview(clip({ decision: 'approved' }))).toBe(false);
    expect(
      needsReview(clip({ post: { slotAt: '2026-10-05T16:00:00Z', state: 'scheduled' } })),
    ).toBe(false);
  });

  it('does not ask about a Short the safety check cleared, even before it has a slot', () => {
    expect(needsReview(clip({ gate: 'cleared' }))).toBe(false);
    expect(needsReview(clip({ gate: 'extra' }))).toBe(false);
  });
});

describe('needsYou', () => {
  it('is empty when Snipster can carry on alone', () => {
    expect(needsYou(none)).toEqual([]);
  });

  it('counts Shorts to review, how long they take and how many were held', () => {
    const clips = [
      clip({ gate: null }),
      clip({ nn: '02', durationS: 75 }),
      clip({ nn: '03', gate: null }),
      clip({ nn: '04', gate: 'cleared' }),
    ];
    expect(needsYou({ ...none, clips })).toEqual([
      {
        kind: 'review',
        id: 'review',
        title: '3 Shorts to review',
        detail: 'About 3 min. 1 was held by the safety check.',
      },
    ]);
  });

  it('asks you to reconnect a channel Google logged out, and to publish a Short in Studio', () => {
    const rows = needsYou({
      ...none,
      channels: [channel({ status: 'needs_reconnect' }), channel({ niche: 'vtubers' })],
      posts: [post({ state: 'manual' }), post({ id: 'p2' })],
    });
    expect(rows.map((r) => [r.kind, r.title])).toEqual([
      ['reconnect', 'Streamer Peaks needs reconnect'],
      ['studio', 'A Short needs publishing in YouTube Studio'],
    ]);
    expect(rows[1]?.id).toBe('p1');
  });

  it('names a failed job’s creator, the step it failed at and why', () => {
    const failed = job({
      status: 'failed',
      stepStates: {
        audio: { status: 'done', updatedAt: '' },
        transcribe: { status: 'failed', error: 'CUDA out of memory', updatedAt: '' },
      },
    });
    expect(needsYou({ ...none, jobs: [failed, job()] })).toEqual([
      {
        kind: 'failed',
        id: 'j2',
        title: 'CaseOh job failed at Transcribe',
        detail: 'CUDA out of memory',
      },
    ]);
  });
});
