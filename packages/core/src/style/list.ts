// Lists a clip channel's Shorts with their views (yt-dlp flat listing: nothing is downloaded) and
// picks the most-viewed as style references (product-plan §8).
import type { Reference, StyleSources } from '@snipster/shared';
import { z } from 'zod';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';

type Channel = StyleSources['channels'][number];

// View counts in a flat listing are rounded ("9.8M"), which is plenty for ranking.
const FlatListingSchema = z.object({
  entries: z.array(
    z.looseObject({
      id: z.string(),
      title: z.string(),
      view_count: z.number().nullish(),
    }),
  ),
});

export function parseListing(json: string, channel: Channel): Reference[] {
  return FlatListingSchema.parse(JSON.parse(json)).entries.map((entry) => ({
    url: `https://www.youtube.com/shorts/${entry.id}`,
    channel: channel.name,
    title: entry.title,
    views: entry.view_count ?? 0,
  }));
}

export async function listChannel(
  ctx: WorkerContext,
  channel: Channel,
  recent: number,
): Promise<Reference[]> {
  const args = [
    '--flat-playlist',
    '--dump-single-json',
    '--playlist-end',
    String(recent),
    channel.url,
  ];
  const { stdout } = await runChecked(ctx.run, ctx.ytDlp, args, {
    timeoutMs: 5 * 60_000,
  });
  return parseListing(stdout, channel);
}

// A channel's newest Shorts are still gathering views (listings carry no dates, newest first).
const SETTLING = 15;

// The judge benchmark: one channel's most- and least-viewed Shorts among those whose views have
// settled. Within one channel and period, channel size and timing don't explain the difference.
export function pickBenchmark(listing: readonly Reference[], perSide: number) {
  const settled = [...listing.slice(SETTLING)].sort((a, b) => b.views - a.views);
  const count = Math.min(perSide, Math.floor(settled.length / 2));
  return { hits: settled.slice(0, count), flops: settled.slice(settled.length - count) };
}

// The most-viewed Shorts of each channel, so no single channel shapes the whole profile.
// A Short that two channels share (a repost) counts once.
export function pickReferences(
  listings: readonly (readonly Reference[])[],
  perChannel: number,
): Reference[] {
  const picked: Reference[] = [];
  for (const listing of listings) {
    const fresh = listing.filter((ref) => !picked.some((p) => p.url === ref.url));
    picked.push(...fresh.sort((a, b) => b.views - a.views).slice(0, perChannel));
  }
  return picked;
}
