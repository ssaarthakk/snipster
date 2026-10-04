import type { Job } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { lastDay } from './home.ts';

const now = new Date('2026-10-04T12:00:00Z');

const job = (id: string, finishedAt: string, status: Job['status'] = 'done'): Job => ({
  id,
  url: `https://www.twitch.tv/videos/${id}`,
  sourceId: 's1',
  status,
  freedAt: null,
  createdAt: '2026-10-03T20:00:00Z',
  stepStates: { judge: { status: 'done', updatedAt: finishedAt } },
});

describe('lastDay', () => {
  it('counts the streams finished in the last 24 hours and the Shorts they made', () => {
    const jobs = [
      job('a', '2026-10-04T03:00:00Z'),
      job('b', '2026-10-04T06:00:00Z'),
      job('c', '2026-10-02T06:00:00Z'),
      job('d', '2026-10-04T06:00:00Z', 'running'),
    ];
    const clips = [{ jobId: 'a' }, { jobId: 'a' }, { jobId: 'b' }, { jobId: 'c' }];
    expect(lastDay(jobs, clips, now)).toBe(
      'In the last day Snipster clipped 2 streams into 3 Shorts.',
    );
  });

  it('says so when nothing was clipped', () => {
    expect(lastDay([], [], now)).toBe('Nothing was clipped in the last day.');
  });

  it('uses the singular for one', () => {
    expect(lastDay([job('a', '2026-10-04T03:00:00Z')], [{ jobId: 'a' }], now)).toBe(
      'In the last day Snipster clipped 1 stream into 1 Short.',
    );
  });
});
