import { CLAUDE_LOGIN } from '@snipster/core';
import type { Job, Post } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { claudeLoginMessage, failedJobMessage, lowDiskMessage, summaryText } from './summary.ts';

const post = (state: Post['state'], slotAt: string): Post => ({
  id: slotAt,
  jobId: 'j1',
  nn: '01',
  niche: 'streamers',
  slotAt,
  state,
  title: 'A Short',
  videoId: null,
  ref: 'sn-1',
  error: null,
  attempts: 0,
  isShort: null,
});

describe('summaryText', () => {
  it('sums up today’s posts, the next day, and Shorts waiting for you', () => {
    const now = new Date('2026-10-03T21:00:00Z');
    const posts = [
      post('published', '2026-10-03T12:00:00.000Z'),
      post('published', '2026-10-03T19:00:00.000Z'),
      post('failed', '2026-10-03T15:00:00.000Z'),
      post('uploaded', '2026-10-04T12:00:00.000Z'),
      post('scheduled', '2026-10-04T19:00:00.000Z'),
      post('published', '2026-10-02T19:00:00.000Z'),
    ];
    expect(summaryText({ posts, held: 3, now })).toBe(
      'Today: 2 published, 1 failed. Next 24 hours: 2 scheduled. 3 held Shorts wait for you in Clips.',
    );
  });

  it('says plainly when nothing happened', () => {
    expect(summaryText({ posts: [], held: 0, now: new Date('2026-10-03T21:00:00Z') })).toBe(
      'Today: nothing published. Next 24 hours: nothing scheduled.',
    );
  });
});

describe('failedJobMessage', () => {
  it('names the stream and the step that failed', () => {
    const job: Job = {
      id: 'j1',
      url: 'https://www.twitch.tv/videos/1',
      sourceId: 's',
      status: 'failed',
      freedAt: null,
      createdAt: 't',
      stepStates: {
        fetch: { status: 'done', updatedAt: 't' },
        diarize: { status: 'failed', error: 'diarize: no token', updatedAt: 't' },
      },
    };
    expect(failedJobMessage(job)).toBe(
      'Clipping https://www.twitch.tv/videos/1 failed: diarize: no token. Retry it from Queue.',
    );
  });
});

describe('lowDiskMessage', () => {
  it('warns below 20 GB free, when a long stream may no longer fit', () => {
    expect(lowDiskMessage(25e9)).toBeNull();
    expect(lowDiskMessage(12.4e9)).toBe(
      'Only 12 GB free on the drive with Snipster’s jobs; a long stream needs 15–20 GB. Free space from Queue.',
    );
  });
});

describe('claudeLoginMessage', () => {
  const job = (error: string): Job => ({
    id: 'j1',
    url: 'https://www.twitch.tv/videos/1',
    status: 'waiting_for_quota',
    createdAt: '2026-10-04T00:00:00.000Z',
    sourceId: null,
    freedAt: null,
    stepStates: {
      rank: { status: 'waiting_for_quota', error, updatedAt: '2026-10-04T01:00:00.000Z' },
    },
  });

  it('asks you to log in when a job waits because Claude Code is logged out', () => {
    expect(claudeLoginMessage(job(`${CLAUDE_LOGIN}: OAuth token has expired`))).toContain('log in');
  });

  it('says nothing for a job waiting on the usage limit', () => {
    expect(claudeLoginMessage(job('Claude usage limit reached'))).toBeNull();
  });
});
