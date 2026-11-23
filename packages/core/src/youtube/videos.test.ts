import { describe, expect, it } from 'vitest';
import { QuotaExceededError, UploadLimitError } from '../errors.ts';
import { fakeHttp, jsonFixture, reply } from '../fake-http.ts';
import { findUploadByRef, isShort, myChannel, videoState } from './videos.ts';

describe('myChannel', () => {
  it('reads the signed-in channel: id, title and its uploads playlist', async () => {
    const { http, requests } = fakeHttp(() => jsonFixture('youtube/channels-mine.json'));
    expect(await myChannel(http, 'token')).toEqual({
      id: 'UCtestStreamers0000000000',
      title: 'Peak Stream Moments',
      uploads: 'UUtestStreamers0000000000',
    });
    expect(requests[0]?.url.searchParams.get('mine')).toBe('true');
    expect(requests[0]?.headers.get('authorization')).toBe('Bearer token');
  });
});

describe('findUploadByRef', () => {
  it('finds an upload among the latest ones by the ref in its description', async () => {
    const { http } = fakeHttp(() => jsonFixture('youtube/playlist-items.json'));
    expect(await findUploadByRef(http, 'token', 'UUx', 'sn-1a2b3c4d')).toBe('lostVideo01');
    expect(await findUploadByRef(http, 'token', 'UUx', 'sn-99999999')).toBeNull();
  });
});

describe('videoState', () => {
  const state = async (file: string) =>
    videoState(fakeHttp(() => jsonFixture(`youtube/${file}.json`)).http, 'token', 'newVideo001');

  it('tells processing, scheduled, published, rejected and locked-private videos apart', async () => {
    expect(await state('video-processing')).toEqual({ state: 'processing' });
    expect(await state('video-scheduled')).toEqual({ state: 'scheduled' });
    expect(await state('video-published')).toEqual({ state: 'published' });
    expect(await state('video-rejected')).toEqual({ state: 'rejected', reason: 'duplicate' });
    // A project that hasn't passed the API audit keeps uploads private and drops publishAt.
    expect(await state('video-locked-private')).toEqual({ state: 'locked' });
  });

  it('does call a public video published when YouTube still flags it as processing', async () => {
    expect(await state('video-public-processing')).toEqual({ state: 'published' });
  });
});

describe('isShort', () => {
  it('is a Short when its /shorts page does not redirect to /watch (a heuristic)', async () => {
    const short = fakeHttp(() => reply('', 200)).http;
    const notShort = fakeHttp(() =>
      reply('', 303, { location: 'https://www.youtube.com/watch?v=x' }),
    ).http;
    expect(await isShort(short, 'x')).toBe(true);
    expect(await isShort(notShort, 'x')).toBe(false);
  });
});

describe('API errors', () => {
  it('turns quotaExceeded and uploadLimitExceeded into typed errors', async () => {
    const quota = fakeHttp(() => jsonFixture('youtube/quota-exceeded.json', 403)).http;
    const limit = fakeHttp(() => jsonFixture('youtube/upload-limit.json', 400)).http;
    await expect(myChannel(quota, 'token')).rejects.toThrow(QuotaExceededError);
    await expect(myChannel(limit, 'token')).rejects.toThrow(UploadLimitError);
  });
});
