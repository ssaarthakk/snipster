// Title, description and channel: discovery reads them to know what kind of video this is and
// to name the speakers (product-plan §6 S5).
import { join, parse } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Metadata } from '@snipster/shared';
import { z } from 'zod';
import { KickVideoSchema, kickVideoUrl, kickVod } from '../discovery/kick.ts';
import { isYouTube } from '../discovery/youtube.ts';
import { ProcessError } from '../errors.ts';
import type { Step } from '../jobs/manifest.ts';
import { writeJson } from '../json-file.ts';
import type { WorkerContext } from '../worker.ts';
import { isUrl } from './fetch.ts';

const InfoSchema = z.looseObject({
  title: z.string(),
  description: z.string().nullish(),
  channel: z.string().nullish(),
  uploader: z.string().nullish(),
  upload_date: z.string().nullish(),
  // A stream's actual start (YouTube), else when the video was made (Twitch: the stream's start).
  release_timestamp: z.number().nullish(),
  timestamp: z.number().nullish(),
});

// YouTube answers "429 Too Many Requests" for a while after many requests from one address;
// waiting usually clears it.
const RATE_LIMIT_WAITS_S = [20, 60];

// Network edges, injectable for tests.
export type MetadataDeps = {
  readonly sleep: (seconds: number) => Promise<void>;
  readonly getJson: (url: string) => Promise<unknown>;
};
const liveDeps: MetadataDeps = {
  sleep: (seconds) => delay(seconds * 1000),
  getJson: async (url) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) {
      throw new ProcessError(`${url} answered ${response.status}`);
    }
    return response.json();
  },
};

// When YouTube blocks yt-dlp ("confirm you're not a bot", lasting 429s), its public oEmbed
// endpoint still gives the title and channel: enough for discovery (no description).
const OEmbedSchema = z.looseObject({ title: z.string(), author_name: z.string() });

async function oEmbedMetadata(url: string, deps: MetadataDeps): Promise<Metadata> {
  const endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;
  const info = OEmbedSchema.parse(await deps.getJson(endpoint));
  return { title: info.title, description: '', channel: info.author_name, uploadDate: null };
}

// Kick's v1 video API writes ISO times with an offset; its channel API "2026-11-11 21:55:21" (UTC).
const kickTime = (time: string) =>
  Date.parse(/[T+Z]/.test(time) ? time : `${time.replace(' ', 'T')}Z`);

// yt-dlp's kick:vod is broken (discovery/kick.ts), and Kick's video API has the stream's title.
async function kickMetadata(uuid: string, deps: MetadataDeps): Promise<Metadata> {
  const { livestream } = KickVideoSchema.parse(await deps.getJson(kickVideoUrl(uuid)));
  return {
    title: livestream.session_title,
    description: '',
    channel: livestream.channel.user.username,
    // yt-dlp's form: "20261116".
    uploadDate: livestream.start_time.slice(0, 10).replaceAll('-', ''),
    startedAt: kickTime(livestream.start_time) / 1000,
  };
}

export async function youTubeMetadata(
  ctx: WorkerContext,
  url: string,
  deps: MetadataDeps = liveDeps,
): Promise<Metadata> {
  const kick = kickVod(url);
  if (kick) {
    return kickMetadata(kick.uuid, deps);
  }
  try {
    return await ytDlpMetadata(ctx, url, deps);
  } catch (error) {
    if (!isYouTube(url)) {
      throw error;
    }
    ctx.log(`yt-dlp could not read the video details (${String(error)}); using YouTube oEmbed`);
    return oEmbedMetadata(url, deps);
  }
}

async function ytDlpMetadata(ctx: WorkerContext, url: string, { sleep }: MetadataDeps) {
  const args = ['--dump-single-json', '--skip-download', '--no-playlist', url];
  const options = { timeoutMs: 5 * 60_000 };
  let result = await ctx.run(ctx.ytDlp, args, options);
  for (const wait of RATE_LIMIT_WAITS_S) {
    if (result.code === 0 || !/HTTP Error 429/.test(result.stderr)) {
      break;
    }
    ctx.log(`YouTube rate limit (429); retrying in ${wait} s`);
    await sleep(wait);
    result = await ctx.run(ctx.ytDlp, args, options);
  }
  if (result.code !== 0) {
    const reason = result.stderr.trim().split('\n').at(-1) ?? `exit ${result.code}`;
    throw new ProcessError(`${ctx.ytDlp} failed (exit ${result.code}): ${reason}`);
  }
  const info = InfoSchema.parse(JSON.parse(result.stdout));
  return {
    title: info.title,
    description: info.description ?? '',
    channel: info.channel ?? info.uploader ?? null,
    uploadDate: info.upload_date ?? null,
    startedAt: info.release_timestamp ?? info.timestamp ?? null,
  };
}

// `channel`: who a local file is from, when known (a live cut names its streamer).
export function metadataStep(
  source: string,
  ctx: WorkerContext,
  channel: string | null = null,
): Step {
  return {
    name: 'metadata',
    version: 1,
    params: { source, ...(channel ? { channel } : {}) },
    inputs: [],
    outputs: ['metadata.json'],
    run: async (jobDir) => {
      const metadata: Metadata = isUrl(source)
        ? await youTubeMetadata(ctx, source)
        : { title: parse(source).name, description: '', channel, uploadDate: null };
      await writeJson(join(jobDir, 'metadata.json'), metadata);
    },
  };
}
