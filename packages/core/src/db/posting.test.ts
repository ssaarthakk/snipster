import { TwitchClientSchema } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { addAlert, dismissAlert, lastAlertAt, listAlerts } from './alerts.ts';
import {
  channelFor,
  channelToken,
  listChannels,
  saveChannel,
  setChannelStatus,
} from './channels.ts';
import { insertJob } from './jobs.ts';
import { openDb } from './open.ts';
import { insertPost, listPosts, updatePost } from './posts.ts';
import { quotaUsed, recordQuota } from './quota.ts';
import { readSecret, writeSecret } from './settings.ts';

const channel = {
  niche: 'streamers',
  channelId: 'UCabc',
  title: 'Peak Stream Moments',
  refreshToken: 'refresh-1',
};

describe('channels', () => {
  it('keeps one channel per niche, and never lists its refresh token', () => {
    const db = openDb(':memory:');
    saveChannel(db, channel);
    saveChannel(db, { ...channel, title: 'Renamed', refreshToken: 'refresh-2' });
    expect(listChannels(db)).toEqual([
      {
        niche: 'streamers',
        channelId: 'UCabc',
        title: 'Renamed',
        status: 'connected',
        pausedUntil: null,
      },
    ]);
    expect(channelToken(db, 'streamers')).toBe('refresh-2');
  });

  it('marks a channel that needs reconnecting, and a reconnect clears it', () => {
    const db = openDb(':memory:');
    saveChannel(db, channel);
    setChannelStatus(db, 'streamers', { status: 'needs_reconnect' });
    expect(channelFor(db, 'streamers')?.status).toBe('needs_reconnect');
    saveChannel(db, channel);
    expect(channelFor(db, 'streamers')?.status).toBe('connected');
  });

  it('refuses the same YouTube channel for two niches', () => {
    const db = openDb(':memory:');
    saveChannel(db, channel);
    expect(() => saveChannel(db, { ...channel, niche: 'vtubers' })).toThrow();
  });
});

describe('posts', () => {
  it('stores scheduled posts in slot order and updates them', () => {
    const db = openDb(':memory:');
    insertJob(db, { id: 'j1', url: 'https://youtu.be/a', sourceId: null });
    const late = { jobId: 'j1', nn: '02', niche: 'streamers', title: 'B' };
    insertPost(db, { ...late, slotAt: '2026-10-04T13:30:00.000Z' });
    const early = insertPost(db, {
      ...late,
      nn: '01',
      title: 'A',
      slotAt: '2026-10-03T13:30:00.000Z',
    });
    updatePost(db, early.id, { state: 'uploaded', videoId: 'vid1', attempts: 1 });
    const posts = listPosts(db);
    expect(posts.map((p) => [p.nn, p.state, p.videoId])).toEqual([
      ['01', 'uploaded', 'vid1'],
      ['02', 'scheduled', null],
    ]);
    expect(posts[0]?.ref).toMatch(/^sn-[0-9a-f]{8}$/);
  });
});

describe('alerts', () => {
  it('raises the same alert at most once an hour', () => {
    const db = openDb(':memory:');
    const at = (iso: string) => new Date(iso);
    const raise = (iso: string) =>
      addAlert(db, { kind: 'quota', message: 'Quota used up' }, at(iso));
    expect(raise('2026-10-03T10:00:00Z')).not.toBeNull();
    expect(raise('2026-10-03T10:30:00Z')).toBeNull();
    expect(raise('2026-10-03T11:01:00Z')).not.toBeNull();
    expect(listAlerts(db)).toHaveLength(2);
  });

  it('hides a dismissed alert, but still knows when that kind was last raised', () => {
    const db = openDb(':memory:');
    expect(lastAlertAt(db, 'reconnect')).toBeNull();
    const at = new Date('2026-10-03T21:00:00Z');
    const alert = addAlert(db, { kind: 'reconnect', message: 'Reconnect vtubers' }, at);
    dismissAlert(db, alert?.id ?? 0);
    expect(listAlerts(db)).toEqual([]);
    expect(lastAlertAt(db, 'reconnect')).toBe(at.toISOString());
  });
});

describe('quota', () => {
  it('adds up uploads and units per quota day', () => {
    const db = openDb(':memory:');
    recordQuota(db, '2026-10-03', { uploads: 1, units: 3 });
    recordQuota(db, '2026-10-03', { uploads: 1, units: 2 });
    expect(quotaUsed(db, '2026-10-03')).toEqual({ uploads: 2, units: 5 });
    expect(quotaUsed(db, '2026-10-04')).toEqual({ uploads: 0, units: 0 });
  });
});

describe('secrets', () => {
  it('keeps API credentials apart from the app settings', () => {
    const db = openDb(':memory:');
    expect(readSecret(db, 'twitch', TwitchClientSchema)).toBeNull();
    writeSecret(db, 'twitch', { clientId: 'id', clientSecret: 'secret' });
    expect(readSecret(db, 'twitch', TwitchClientSchema)).toEqual({
      clientId: 'id',
      clientSecret: 'secret',
    });
  });
});
