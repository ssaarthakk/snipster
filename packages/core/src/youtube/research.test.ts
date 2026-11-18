import { describe, expect, it } from 'vitest';
import { fakeHttp, reply } from '../fake-http.ts';
import { researchShorts } from './research.ts';

const NOW = new Date('2026-11-18T12:00:00Z');
const json = (body: unknown) => reply(JSON.stringify(body));
const video = (id: string, duration: string, views: string) => ({
  id,
  snippet: {
    title: id,
    channelId: 'ch',
    channelTitle: 'Chan',
    publishedAt: '2026-11-17T12:00:00Z',
  },
  // likeCount and commentCount are missing when a channel hides them.
  statistics: { viewCount: views },
  contentDetails: { duration },
});

describe('researchShorts', () => {
  it('does keep only Shorts (≤ 180 s, /shorts stays) and score them', async () => {
    const answers: Record<string, unknown> = {
      search: { items: ['a', 'b', 'long', 'wide'].map((videoId) => ({ id: { videoId } })) },
      videos: {
        items: [
          video('a', 'PT30S', '1000'),
          video('b', 'PT45S', '900000'),
          video('long', 'PT3M30S', '5000000'),
          video('wide', 'PT50S', '7000000'),
        ],
      },
      channels: { items: [{ id: 'ch', statistics: { viewCount: '1000000', videoCount: '100' } }] },
    };
    // A regular video's /shorts page redirects to /watch.
    const page = (url: URL) =>
      url.pathname.endsWith('/wide') ? reply('', 303, { location: '/watch?v=wide' }) : reply('');
    const { http, requests } = fakeHttp(({ url, method }) =>
      method === 'HEAD' ? page(url) : json(answers[url.pathname.split('/').at(-1) ?? '']),
    );
    const shorts = await researchShorts(http, 'token', { q: 'gta 6', window: 7, top: 20 }, NOW);
    expect(shorts.map((s) => [s.id, s.views, s.likes, s.ageH])).toEqual([
      ['b', 900000, 0, 24],
      ['a', 1000, 0, 24],
    ]);
    const search = requests[0]?.url.searchParams;
    expect(search?.get('publishedAfter')).toBe('2026-11-11T12:00:00.000Z');
    expect(search?.get('videoDuration')).toBe('short');
    expect(requests.filter((r) => r.method === 'HEAD')).toHaveLength(3);
  });
});
