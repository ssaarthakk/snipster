import { describe, expect, it } from 'vitest';
import { YouTubeError } from '../errors.ts';
import { fakeHttp, jsonFixture } from '../fake-http.ts';
import { videoStats } from './analytics.ts';

const WINDOW = { videoId: 'vid123', start: '2026-10-01', end: '2026-10-07' };

describe('videoStats', () => {
  it('asks for one video’s first-week numbers and reads them by column name', async () => {
    const { http, requests } = fakeHttp(() => jsonFixture('youtube/analytics-video.json'));
    expect(await videoStats(http, 'token', WINDOW)).toEqual({
      views: 15230,
      engagedViews: 9811,
      avgViewPct: 87.4,
      avgViewS: 24,
      likes: 612,
      subsGained: 31,
    });
    const url = requests[0]?.url;
    expect(url?.host).toBe('youtubeanalytics.googleapis.com');
    expect(Object.fromEntries(url?.searchParams ?? [])).toMatchObject({
      ids: 'channel==MINE',
      startDate: '2026-10-01',
      endDate: '2026-10-07',
      filters: 'video==vid123',
    });
    expect(requests[0]?.headers.get('authorization')).toBe('Bearer token');
  });

  it('returns nothing while YouTube has no numbers for the video yet', async () => {
    const { http } = fakeHttp(() => jsonFixture('youtube/analytics-empty.json'));
    expect(await videoStats(http, 'token', WINDOW)).toBeNull();
  });

  it('throws YouTube’s reason when the login may not read analytics', async () => {
    const { http } = fakeHttp(() => jsonFixture('youtube/analytics-forbidden.json', 403));
    const error = await videoStats(http, 'token', WINDOW).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(YouTubeError);
    expect((error as YouTubeError).reason).toBe('insufficientPermissions');
  });
});
