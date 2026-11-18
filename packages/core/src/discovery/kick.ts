// New finished VODs, their clips and chat on a Kick source (Phase 14, 15), from Kick's website API. It is
// unofficial (the official API has no VODs or clips), so every answer is checked with Zod. It needs
// no login, and its VOD list marks the one still streaming, like Twitch's live check.
import { type Chat, NO_CHAT, type TwitchClips } from '@snipster/shared';
import { z } from 'zod';
import { KickError } from '../errors.ts';
import type { Http } from '../http.ts';
import { type FoundVideo, MIN_DURATION_S } from './youtube.ts';

const API = 'https://kick.com/api/v2/channels';

// "https://kick.com/xqc" → "xqc" (a VOD link is not a channel).
export const kickSlug = (url: string) =>
  /kick\.com\/([\w-]+)\/?$/.exec(url)?.[1]?.toLowerCase() ?? null;

export type KickVod = { readonly slug: string; readonly uuid: string };

// "https://kick.com/xqc/videos/<uuid>", the link yt-dlp's kick:vod downloads.
export function kickVod(url: string): KickVod | null {
  const match = /kick\.com\/([\w-]+)\/videos\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})/.exec(
    url,
  );
  return match?.[1] && match[2] ? { slug: match[1].toLowerCase(), uuid: match[2] } : null;
}

// One VOD on Kick's v1 video API: its HLS link and its stream. yt-dlp's kick:vod asks Kick's newer
// playback API instead, which has answered NOT_FOUND for every VOD since 2026-11-18; this one still
// answers, and yt-dlp reads the HLS link as a plain stream (the same formats; sections work).
export const kickVideoUrl = (uuid: string) => `https://kick.com/api/v1/video/${uuid}`;
export const KickVideoSchema = z.object({
  source: z.url(),
  livestream: z.object({
    session_title: z.string(),
    start_time: z.string(),
    channel: z.object({ slug: z.string(), user: z.object({ username: z.string() }) }),
  }),
});

// A Kick VOD link's HLS link; any other link is null.
export async function kickSource(http: Http, url: string): Promise<string | null> {
  const vod = kickVod(url);
  if (!vod) {
    return null;
  }
  const response = await http(kickVideoUrl(vod.uuid), { headers: { accept: 'application/json' } });
  if (!response.ok) {
    throw new KickError(`Kick video ${vod.uuid} answered HTTP ${response.status}`);
  }
  return KickVideoSchema.parse(await response.json()).source;
}

async function kick<T>(http: Http, path: string, schema: z.ZodType<T>): Promise<T> {
  const response = await http(`${API}/${path}`, { headers: { accept: 'application/json' } });
  if (!response.ok) {
    throw new KickError(`Kick ${path.split('?')[0]} answered HTTP ${response.status}`);
  }
  return schema.parse(await response.json());
}

export async function kickFollowers(http: Http, slug: string): Promise<number> {
  // Kick sends the count as a string ("1568170").
  const channel = await kick(http, slug, z.object({ followers_count: z.coerce.number() }));
  return channel.followers_count;
}

// The channel's id (its chat's) and, while it streams, its stream (15c).
const LiveChannelSchema = z.object({
  id: z.number(),
  livestream: z
    .object({
      is_live: z.boolean(),
      session_title: z.string(),
      start_time: z.string(),
      viewer_count: z.number().default(0),
      categories: z.array(z.object({ name: z.string() })).default([]),
    })
    .nullable(),
});

export async function kickLive(http: Http, slug: string) {
  const { id, livestream } = await kick(http, slug, LiveChannelSchema);
  return livestream?.is_live
    ? {
        channelId: id,
        title: livestream.session_title,
        categories: livestream.categories.map((c) => c.name),
        startedAt: utc(livestream.start_time),
        viewers: livestream.viewer_count,
      }
    : null;
}

// Kick writes UTC times as "2026-11-11 21:55:21".
const utc = (time: string) => Date.parse(`${time.replace(' ', 'T')}Z`);

// The channel's recent streams (one page, newest first). `id` is the stream's, which its clips
// name; `duration` is in ms, and 0 while it streams.
const StreamsSchema = z.array(
  z.object({
    id: z.number(),
    channel_id: z.number(),
    session_title: z.string(),
    is_live: z.boolean(),
    start_time: z.string(),
    duration: z.number(),
    video: z.object({ uuid: z.string() }),
  }),
);
type Stream = z.infer<typeof StreamsSchema>[number];

const streamsOf = (http: Http, slug: string) => kick(http, `${slug}/videos`, StreamsSchema);

// Null for a VOD gone from the channel's recent list (a pasted old link): clips and chat only add a
// signal, so it gets none.
const streamOf = async (http: Http, vod: KickVod) =>
  (await streamsOf(http, vod.slug)).find((s) => s.video.uuid === vod.uuid) ?? null;

type Query = { readonly slug: string; readonly since: Date };

export async function finishedKickVods(http: Http, { slug, since }: Query): Promise<FoundVideo[]> {
  return (await streamsOf(http, slug))
    .filter((s) => !s.is_live && s.duration / 1000 >= MIN_DURATION_S)
    .filter((s) => utc(s.start_time) >= since.getTime())
    .map((s) => ({
      url: `https://kick.com/${slug}/videos/${s.video.uuid}`,
      title: s.session_title,
      publishedAt: new Date(utc(s.start_time)).toISOString(),
    }));
}

// Kick has no VOD offset for a clip (`vod_starts_at` is always 0), so it is placed from when it was
// made: a clip is the `duration` seconds before that.
const ClipsPageSchema = z.object({
  clips: z.array(
    z.object({
      livestream_id: z.string(),
      category_id: z.string(),
      views: z.number().int(),
      duration: z.number(),
      created_at: z.string(),
    }),
  ),
  nextCursor: z.string().nullish(),
});

// ponytail: 25 pages of 20 (newest first); a VOD with more clips made after it loses its oldest.
const MAX_CLIP_PAGES = 25;

function clipsIn(stream: Stream, clips: z.infer<typeof ClipsPageSchema>['clips']): TwitchClips {
  const start = utc(stream.start_time);
  return clips
    .filter((clip) => clip.livestream_id === String(stream.id))
    .map((clip) => ({
      offsetS: Math.max(0, (Date.parse(clip.created_at) - start) / 1000 - clip.duration),
      durationS: clip.duration,
      views: clip.views,
      gameId: clip.category_id,
    }));
}

// The clips viewers made of one VOD, read newest first back to the VOD's start.
export async function kickVodClips(http: Http, vod: KickVod): Promise<TwitchClips> {
  const stream = await streamOf(http, vod);
  if (!stream) {
    return [];
  }
  const query = new URLSearchParams({ sort: 'date', time: 'all' });
  const clips: TwitchClips = [];
  for (let page = 0; page < MAX_CLIP_PAGES; page++) {
    const page = await kick(http, `${vod.slug}/clips?${query}`, ClipsPageSchema);
    clips.push(...clipsIn(stream, page.clips));
    const oldest = page.clips.at(-1);
    if (!page.nextCursor || !oldest || Date.parse(oldest.created_at) < utc(stream.start_time)) {
      break;
    }
    query.set('cursor', page.nextCursor);
  }
  return clips;
}

// Chat history: a page is the 25 messages before its cursor (a time in µs), newest first, and the
// cursor of the next, older page. Calls go one at a time: 6 at once got HTTP 429 within minutes,
// while 400 in a row (~1.3 s each) did not (2026-11-17).
const ChatPageSchema = z.object({
  data: z.object({
    messages: z.array(z.object({ created_at: z.string() })),
    cursor: z.string().nullish(),
  }),
});
const CHAT_PAGE = 25;
const CHAT_JUMP_S = 10;
const MIN_SPAN_S = 0.1;

type Walk = { readonly rate: number[]; readonly startMs: number };

const secondOf = ({ startMs }: Walk, ms: number) => Math.floor((ms - startMs) / 1000);

// Counts one page into the rate; the cursor of the page before it, or null at the VOD's start.
// ponytail: when chat outruns a page (25 messages in under 10 s), the rest of those 10 s is filled
// at the page's rate and skipped, so a call covers at least 10 s however busy chat is.
function countPage(walk: Walk, cursorMs: number, page: z.infer<typeof ChatPageSchema>) {
  const times = page.data.messages.map((m) => Date.parse(m.created_at));
  for (const t of times.filter((t) => t >= walk.startMs)) {
    const second = secondOf(walk, t);
    walk.rate[second] = (walk.rate[second] ?? 0) + 1;
  }
  // The next cursor is the oldest message's time to the µs. created_at has whole seconds only: a
  // full page read as 25 a second at most, so a 12 msg/s chat showed no spike (2026-11-17).
  const next = page.data.cursor ? Number(page.data.cursor) / 1000 : null;
  const oldest = next ?? times.reduce((min, t) => Math.min(min, t), cursorMs);
  const spanS = (cursorMs - oldest) / 1000;
  if (times.length === CHAT_PAGE && spanS < CHAT_JUMP_S) {
    const jumpMs = cursorMs - CHAT_JUMP_S * 1000;
    const perS = CHAT_PAGE / Math.max(MIN_SPAN_S, spanS);
    for (let at = Math.max(jumpMs, walk.startMs); at < cursorMs; at += 1000) {
      walk.rate[secondOf(walk, at)] = perS;
    }
    return jumpMs > walk.startMs ? jumpMs : null;
  }
  return times.length && next !== null && next > walk.startMs ? next : null;
}

// The newest page of live chat (15c): Kick's realtime chat needs a token now (Centrifugo, since
// 2026-10), so live chat is read by polling the same history API.
const LivePageSchema = z.object({
  data: z.object({ messages: z.array(z.object({ id: z.string(), created_at: z.string() })) }),
});

export async function kickLatestChat(http: Http, channelId: number) {
  const page = await kick(http, `${channelId}/messages`, LivePageSchema);
  return page.data.messages.map((m) => ({ id: m.id, atMs: Date.parse(m.created_at) }));
}

// Messages per VOD second, read from the VOD's end back to its start: ~1 call per 20 s of a 1 msg/s
// chat (xQc), at most 1 per 10 s of a busier one.
export async function kickVodChat(http: Http, vod: KickVod): Promise<Chat> {
  const stream = await streamOf(http, vod);
  if (!stream) {
    return NO_CHAT;
  }
  const startMs = utc(stream.start_time);
  const walk: Walk = {
    rate: Array.from({ length: Math.ceil(stream.duration / 1000) }, () => 0),
    startMs,
  };
  let cursorMs: number | null = startMs + stream.duration;
  while (cursorMs !== null) {
    const path = `${stream.channel_id}/messages?cursor=${Math.round(cursorMs * 1000)}`;
    cursorMs = countPage(walk, cursorMs, await kick(http, path, ChatPageSchema));
  }
  return { rate: walk.rate.map((n) => Math.round(n * 100) / 100) };
}
