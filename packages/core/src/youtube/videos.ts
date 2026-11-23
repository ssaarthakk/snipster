// Reading YouTube (1 quota unit per call): which channel signed in, its latest uploads (to find a
// lost upload by its ref), and how far an upload got.
import { z } from 'zod';
import { YouTubeError } from '../errors.ts';
import type { Http } from '../http.ts';
import { getItems } from './api.ts';

const ChannelSchema = z.object({
  id: z.string(),
  snippet: z.object({ title: z.string() }),
  contentDetails: z.object({ relatedPlaylists: z.object({ uploads: z.string() }) }),
});

export async function myChannel(http: Http, token: string) {
  const params = { part: 'snippet,contentDetails', mine: 'true' };
  const [channel] = await getItems(http, token, { path: 'channels', params, item: ChannelSchema });
  if (!channel) {
    throw new YouTubeError('This Google account has no YouTube channel');
  }
  return {
    id: channel.id,
    title: channel.snippet.title,
    uploads: channel.contentDetails.relatedPlaylists.uploads,
  };
}

const PlaylistItemSchema = z.object({
  snippet: z.object({
    description: z.string().default(''),
    resourceId: z.object({ videoId: z.string() }),
  }),
});

// The upload whose description carries this ref, among the channel's 25 latest.
export async function findUploadByRef(
  http: Http,
  token: string,
  uploadsPlaylist: string,
  ref: string,
): Promise<string | null> {
  const params = { part: 'snippet', playlistId: uploadsPlaylist, maxResults: '25' };
  const items = await getItems(http, token, {
    path: 'playlistItems',
    params,
    item: PlaylistItemSchema,
  });
  const found = items.find((item) => item.snippet.description.includes(`ref: ${ref}`));
  return found?.snippet.resourceId.videoId ?? null;
}

const VideoSchema = z.object({
  status: z.object({
    uploadStatus: z.string(),
    privacyStatus: z.string(),
    publishAt: z.string().optional(),
    rejectionReason: z.string().optional(),
    failureReason: z.string().optional(),
  }),
  processingDetails: z.object({ processingStatus: z.string() }).optional(),
});

export type VideoState =
  | { readonly state: 'processing' | 'scheduled' | 'published' | 'locked' | 'missing' }
  | { readonly state: 'rejected'; readonly reason: string };

// locked: processed but private with no publish time. An unaudited API project's uploads stay
// private (Google drops publishAt), so it has to be published by hand in YouTube Studio.
export async function videoState(http: Http, token: string, videoId: string): Promise<VideoState> {
  const params = { part: 'status,processingDetails', id: videoId };
  const [video] = await getItems(http, token, { path: 'videos', params, item: VideoSchema });
  if (!video) {
    return { state: 'missing' };
  }
  const { status } = video;
  if (status.uploadStatus === 'rejected' || status.uploadStatus === 'failed') {
    const reason = status.rejectionReason ?? status.failureReason ?? status.uploadStatus;
    return { state: 'rejected', reason };
  }
  // Uploads go up private, so public means it went out, even if YouTube's processing flag is stuck.
  if (status.privacyStatus !== 'private') {
    return { state: 'published' };
  }
  const processing = video.processingDetails?.processingStatus === 'processing';
  if (status.uploadStatus === 'uploaded' || processing) {
    return { state: 'processing' };
  }
  return { state: status.publishAt ? 'scheduled' : 'locked' };
}

// Whether YouTube shows the video as a Short: its /shorts page stays, a regular video's redirects
// to /watch. A heuristic (not an API), so the poster only records it.
export async function isShort(http: Http, videoId: string): Promise<boolean | null> {
  const response = await http(`https://www.youtube.com/shorts/${videoId}`, {
    method: 'HEAD',
    redirect: 'manual',
  });
  if (response.status >= 300 && response.status < 400) {
    return !(response.headers.get('location') ?? '').includes('/watch');
  }
  return response.ok ? true : null;
}
