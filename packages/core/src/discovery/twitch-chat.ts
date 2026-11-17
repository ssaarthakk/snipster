// A Twitch VOD's chat rate (Phase 15b), from Twitch's own web GQL API: Helix has no chat history.
// It is unofficial, so every answer is checked with Zod. Cursor paging fails Twitch's integrity
// check; jumping by offset doesn't (200 calls in a row, ~0.5 s each, 2026-11-17), so the walk only
// ever asks for "the page from second N".
import type { Chat } from '@snipster/shared';
import { z } from 'zod';
import { TwitchError } from '../errors.ts';
import type { Http } from '../http.ts';

const GQL = 'https://gql.twitch.tv/gql';
// The Twitch website's public client id, which these GQL calls need (no login).
const WEB_CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
const COMMENTS_HASH = 'b70a3591ff0f4e0313d126c6a1502d79a1c02baebb288227c582044aa76adf6a';

const VideoSchema = z.object({
  data: z.object({ video: z.object({ lengthSeconds: z.number().int().nonnegative() }).nullable() }),
});
const CommentsSchema = z.object({
  edges: z.array(
    z.object({ node: z.object({ contentOffsetSeconds: z.number(), createdAt: z.string() }) }),
  ),
  pageInfo: z.object({ hasNextPage: z.boolean() }),
});
type Page = z.infer<typeof CommentsSchema>;
const PageSchema = z.object({
  errors: z.array(z.object({ message: z.string() })).optional(),
  data: z.object({ video: z.object({ comments: CommentsSchema.nullable() }).nullable() }),
});

async function gql<T>(http: Http, body: unknown, schema: z.ZodType<T>): Promise<T> {
  const response = await http(GQL, {
    method: 'POST',
    headers: { 'Client-ID': WEB_CLIENT_ID },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new TwitchError(`Twitch chat answered HTTP ${response.status}`);
  }
  return schema.parse(await response.json());
}

async function pageAt(http: Http, videoID: string, offset: number): Promise<Page> {
  const body = {
    operationName: 'VideoCommentsByOffsetOrCursor',
    variables: { videoID, contentOffsetSeconds: offset },
    extensions: { persistedQuery: { version: 1, sha256Hash: COMMENTS_HASH } },
  };
  const page = await gql(http, body, PageSchema);
  const comments = page.data.video?.comments;
  if (!comments) {
    throw new TwitchError(`Twitch chat refused: ${page.errors?.[0]?.message ?? 'no comments'}`);
  }
  return comments;
}

const JUMP_S = 10;
const MIN_SPAN_S = 0.1;

// Counts one page into the rate; the next offset to read, or null at the end of chat.
// ponytail: when chat outruns a page (a full page in under 10 s), those 10 s are filled at the
// page's rate and skipped, so a call covers at least 10 s however busy chat is (as on Kick).
function countPage(rate: number[], offset: number, page: Page): number | null {
  const nodes = page.edges.map((e) => e.node);
  const last = nodes.at(-1);
  if (!last) {
    return null;
  }
  if (page.pageInfo.hasNextPage && last.contentOffsetSeconds - offset < JUMP_S) {
    // Offsets are whole seconds; createdAt has ms, so it gives the page's real span.
    const spanS = (Date.parse(last.createdAt) - Date.parse(nodes[0]?.createdAt ?? '')) / 1000;
    const perS = nodes.length / Math.max(MIN_SPAN_S, spanS || 0);
    rate.fill(perS, offset, offset + JUMP_S);
    return offset + JUMP_S;
  }
  // The page may stop partway through its last second: that second is read again from the next page.
  const end = page.pageInfo.hasNextPage ? last.contentOffsetSeconds : null;
  for (const node of nodes.filter((n) => end === null || n.contentOffsetSeconds < end)) {
    const s = Math.floor(node.contentOffsetSeconds);
    rate[s] = (rate[s] ?? 0) + 1;
  }
  return end;
}

// Messages per VOD second: ~1 call per minute of a quiet chat, at most 1 per 10 s of a busy one.
export async function twitchVodChat(http: Http, videoId: string): Promise<Chat> {
  const query = `{ video(id: ${JSON.stringify(videoId)}) { lengthSeconds } }`;
  const video = (await gql(http, { query }, VideoSchema)).data.video;
  if (!video) {
    throw new TwitchError(`Twitch has no VOD ${videoId}`);
  }
  const rate = Array.from({ length: video.lengthSeconds }, () => 0);
  let offset: number | null = 0;
  while (offset !== null && offset < video.lengthSeconds) {
    offset = countPage(rate, offset, await pageAt(http, videoId, offset));
  }
  return { rate: rate.slice(0, video.lengthSeconds).map((n) => Math.round(n * 100) / 100) };
}
