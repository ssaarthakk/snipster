// Shorts research (16g): one search (the most viewed short videos for a query in a window), their
// stats and their channels' stats, then only real Shorts (≤ 180 s, and /shorts doesn't redirect),
// scored. Search costs 100 quota units, the two lists 1 each.
import type { ResearchQuery, ResearchShort } from '@snipster/shared';
import { z } from 'zod';
import { parseDuration } from '../discovery/youtube.ts';
import type { Http } from '../http.ts';
import { getItems } from './api.ts';
import { type FoundShort, scoreShorts } from './research-score.ts';
import { isShort } from './videos.ts';

export const RESEARCH_UNITS = 102;
const MAX_S = 180;
const DAY_MS = 86_400_000;

const count = z.coerce.number().default(0);
const SearchItemSchema = z.object({ id: z.object({ videoId: z.string().optional() }) });
const VideoSchema = z.object({
  id: z.string(),
  snippet: z.object({
    title: z.string(),
    channelId: z.string(),
    channelTitle: z.string(),
    publishedAt: z.string(),
  }),
  statistics: z.object({ viewCount: count, likeCount: count, commentCount: count }),
  contentDetails: z.object({ duration: z.string() }),
});
const ChannelSchema = z.object({
  id: z.string(),
  statistics: z.object({ viewCount: count, videoCount: count }),
});

async function found(http: Http, token: string, query: ResearchQuery, now: Date) {
  const publishedAfter = new Date(now.getTime() - query.window * DAY_MS).toISOString();
  const params = { part: 'id', type: 'video', videoDuration: 'short', order: 'viewCount' };
  const hits = await getItems(http, token, {
    path: 'search',
    params: { ...params, q: query.q, publishedAfter, maxResults: '50' },
    item: SearchItemSchema,
  });
  const ids = hits.flatMap((h) => (h.id.videoId ? [h.id.videoId] : []));
  if (!ids.length) {
    return [];
  }
  const part = 'snippet,statistics,contentDetails';
  const videos = await getItems(http, token, {
    path: 'videos',
    params: { part, id: ids.join(',') },
    item: VideoSchema,
  });
  return videos.map(
    (v): FoundShort => ({
      id: v.id,
      title: v.snippet.title,
      channel: v.snippet.channelTitle,
      channelId: v.snippet.channelId,
      publishedAt: v.snippet.publishedAt,
      durationS: parseDuration(v.contentDetails.duration),
      views: v.statistics.viewCount,
      likes: v.statistics.likeCount,
      comments: v.statistics.commentCount,
    }),
  );
}

// Each channel's views per public video.
async function channelAverages(http: Http, token: string, channelIds: readonly string[]) {
  const id = [...new Set(channelIds)].join(',');
  const params = { part: 'statistics', id };
  const channels = await getItems(http, token, { path: 'channels', params, item: ChannelSchema });
  return new Map(
    channels.map((c) => [
      c.id,
      c.statistics.videoCount ? c.statistics.viewCount / c.statistics.videoCount : 0,
    ]),
  );
}

export async function researchShorts(
  http: Http,
  token: string,
  query: ResearchQuery,
  now = new Date(),
): Promise<ResearchShort[]> {
  const short = (await found(http, token, query, now)).filter((f) => f.durationS <= MAX_S);
  // A page that can't be checked (offline, an odd answer) keeps the video: the API said it's short.
  const page = async (id: string) => isShort(http, id).catch(() => null);
  const kept = await Promise.all(short.map(async (f) => ((await page(f.id)) === false ? [] : [f])));
  const shorts = kept.flat();
  if (!shorts.length) {
    return [];
  }
  const averages = await channelAverages(
    http,
    token,
    shorts.map((f) => f.channelId),
  );
  return scoreShorts(shorts, averages, now).slice(0, query.top);
}
