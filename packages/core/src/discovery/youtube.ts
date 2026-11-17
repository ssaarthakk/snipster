// New finished streams on a YouTube source (product-plan §10 Sources): the channel's RSS feed lists
// its latest uploads (no quota; when it fails, the uploads playlist, 1 unit), then one videos.list
// call (1 unit) tells finished streams from lives, premieres and Shorts. The feed has no live state.
import { z } from 'zod';
import { YouTubeError } from '../errors.ts';
import type { Http } from '../http.ts';
import { getItems } from '../youtube/api.ts';

// Clips need a long video; anything shorter is a Short, a trailer or a snippet.
export const MIN_DURATION_S = 30 * 60;

export type FoundVideo = {
  readonly url: string;
  readonly title: string;
  readonly publishedAt: string;
};

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
};
const decode = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e: string) => ENTITIES[e] ?? _);
const tag = (xml: string, name: string) =>
  decode(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml)?.[1]?.trim() ?? '');

export function parseFeed(xml: string) {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, entry = '']) => ({
    videoId: tag(entry, 'yt:videoId'),
    title: tag(entry, 'title'),
    published: tag(entry, 'published'),
  }));
}

// "PT3H2M10S" (YouTube) or "3h2m10s" (Twitch), in seconds.
export function parseDuration(text: string): number {
  const iso = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(text);
  const twitch = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(text);
  const [d = 0, h = 0, m = 0, s = 0] = iso
    ? iso.slice(1).map((n) => Number(n ?? 0))
    : [0, ...(twitch?.slice(1) ?? []).map((n) => Number(n ?? 0))];
  return ((d * 24 + h) * 60 + m) * 60 + s;
}

export const isYouTube = (url: string) =>
  /^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be)\//i.test(url);

export const channelHandle = (url: string) => /youtube\.com\/(@[\w.-]+)/.exec(url)?.[1] ?? null;

const IdSchema = z.object({ id: z.string() });

// The channel id of a source URL (…/channel/UC…, free; or …/@handle, 1 unit), and the units spent.
export async function resolveChannelId(http: Http, token: string, url: string) {
  const direct = /youtube\.com\/channel\/(UC[\w-]+)/.exec(url)?.[1];
  if (direct) {
    return { id: direct, units: 0 };
  }
  const handle = channelHandle(url);
  const params = { part: 'id', forHandle: handle ?? '' };
  const found = handle
    ? await getItems(http, token, { path: 'channels', params, item: IdSchema })
    : [];
  const id = found[0]?.id;
  if (!id) {
    throw new YouTubeError(`Can't tell the YouTube channel from ${url}`);
  }
  return { id, units: 1 };
}

const StatisticsSchema = z.object({
  // Missing when the channel hides it.
  statistics: z.object({ subscriberCount: z.string().optional() }),
});

// A channel's subscribers (0 when hidden), and the units spent.
export async function youtubeSubscribers(http: Http, token: string, channelId: string) {
  const params = { part: 'statistics', id: channelId };
  const found = await getItems(http, token, { path: 'channels', params, item: StatisticsSchema });
  return { subscribers: Number(found[0]?.statistics.subscriberCount ?? 0), units: 1 };
}

const DetailsSchema = z.object({
  id: z.string(),
  snippet: z.object({
    title: z.string(),
    publishedAt: z.string(),
    liveBroadcastContent: z.string(),
  }),
  contentDetails: z.object({ duration: z.string() }),
  liveStreamingDetails: z.object({ actualEndTime: z.string().optional() }).optional(),
});

type Details = z.infer<typeof DetailsSchema>;

// Finished: not live or upcoming, and a stream only once it has an end time.
const finished = (v: Details, since: Date) =>
  v.snippet.liveBroadcastContent === 'none' &&
  (!v.liveStreamingDetails || v.liveStreamingDetails.actualEndTime !== undefined) &&
  parseDuration(v.contentDetails.duration) >= MIN_DURATION_S &&
  Date.parse(v.snippet.publishedAt) >= since.getTime();

type Query = { readonly channelId: string; readonly since: Date };

const UploadSchema = z.object({
  contentDetails: z.object({ videoId: z.string(), videoPublishedAt: z.string().optional() }),
});

// The channel's latest uploads: its RSS feed (free), or, when the feed fails (it answered 500/404
// for several channels one night, 2026-10-04), its uploads playlist (1 unit).
async function recentUploads(http: Http, token: string, query: Query) {
  const feed = await http(`https://www.youtube.com/feeds/videos.xml?channel_id=${query.channelId}`);
  if (feed.ok) {
    const entries = parseFeed(await feed.text()).map((e) => ({ id: e.videoId, at: e.published }));
    return { entries, units: 0 };
  }
  const params = {
    part: 'contentDetails',
    playlistId: `UU${query.channelId.slice(2)}`,
    maxResults: '15',
  };
  const items = await getItems(http, token, {
    path: 'playlistItems',
    params,
    item: UploadSchema,
  }).catch((error: unknown) => {
    throw new YouTubeError(
      `The YouTube feed of ${query.channelId} answered HTTP ${feed.status}, and its uploads list failed too: ${String(error)}`,
    );
  });
  const entries = items.map(({ contentDetails: c }) => ({
    id: c.videoId,
    at: c.videoPublishedAt ?? '',
  }));
  return { entries, units: 1 };
}

// The finished videos, and the API units spent (the feed is free; playlistItems and videos.list
// cost 1 each).
export async function finishedVideos(
  http: Http,
  token: string,
  query: Query,
): Promise<{ videos: FoundVideo[]; units: number }> {
  const uploads = await recentUploads(http, token, query);
  const recent = uploads.entries.filter((e) => Date.parse(e.at) >= query.since.getTime());
  if (!recent.length) {
    return { videos: [], units: uploads.units };
  }
  const params = {
    part: 'snippet,contentDetails,liveStreamingDetails',
    id: recent.map((e) => e.id).join(','),
  };
  const items = await getItems(http, token, { path: 'videos', params, item: DetailsSchema });
  const videos = items
    .filter((v) => finished(v, query.since))
    .map((v) => ({
      url: `https://www.youtube.com/watch?v=${v.id}`,
      title: v.snippet.title,
      publishedAt: v.snippet.publishedAt,
    }));
  return { videos, units: uploads.units + 1 };
}
