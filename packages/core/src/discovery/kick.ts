// New finished VODs and their clips on a Kick source (Phase 14), from Kick's website API. It is
// unofficial (the official API has no VODs or clips), so every answer is checked with Zod. It needs
// no login, and its VOD list marks the one still streaming, like Twitch's live check.
import type { TwitchClips } from '@snipster/shared';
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

// Kick writes UTC times as "2026-11-11 21:55:21".
const utc = (time: string) => Date.parse(`${time.replace(' ', 'T')}Z`);

// The channel's recent streams (one page, newest first). `id` is the stream's, which its clips
// name; `duration` is in ms, and 0 while it streams.
const StreamsSchema = z.array(
  z.object({
    id: z.number(),
    session_title: z.string(),
    is_live: z.boolean(),
    start_time: z.string(),
    duration: z.number(),
    video: z.object({ uuid: z.string() }),
  }),
);
type Stream = z.infer<typeof StreamsSchema>[number];

const streamsOf = (http: Http, slug: string) => kick(http, `${slug}/videos`, StreamsSchema);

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

// The clips viewers made of one VOD, read newest first back to the VOD's start. None for a VOD
// gone from the channel's recent list (a pasted old link): clips only add a signal.
export async function kickVodClips(http: Http, vod: KickVod): Promise<TwitchClips> {
  const stream = (await streamsOf(http, vod.slug)).find((s) => s.video.uuid === vod.uuid);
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
