// New finished streams on a YouTube source (product-plan §10 Sources): the channel's RSS feed lists
// its latest uploads (no quota), then one videos.list call (1 unit) tells finished streams from
// lives, premieres and Shorts. The feed has no live state.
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

// The finished videos, and the API units spent (the feed is free; videos.list costs 1).
export async function finishedVideos(
  http: Http,
  token: string,
  query: Query,
): Promise<{ videos: FoundVideo[]; units: number }> {
  const feed = await http(`https://www.youtube.com/feeds/videos.xml?channel_id=${query.channelId}`);
  if (!feed.ok) {
    throw new YouTubeError(`The YouTube feed of ${query.channelId} answered HTTP ${feed.status}`);
  }
  const recent = parseFeed(await feed.text()).filter(
    (e) => Date.parse(e.published) >= query.since.getTime(),
  );
  if (!recent.length) {
    return { videos: [], units: 0 };
  }
  const params = {
    part: 'snippet,contentDetails,liveStreamingDetails',
    id: recent.map((e) => e.videoId).join(','),
  };
  const items = await getItems(http, token, { path: 'videos', params, item: DetailsSchema });
  const videos = items
    .filter((v) => finished(v, query.since))
    .map((v) => ({
      url: `https://www.youtube.com/watch?v=${v.id}`,
      title: v.snippet.title,
      publishedAt: v.snippet.publishedAt,
    }));
  return { videos, units: 1 };
}
