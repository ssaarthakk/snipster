// Uploading a Short (product-plan §6 S12): always private with publishAt, so YouTube publishes it
// at its slot even when this PC is off. YouTube's resumable protocol: one session per video; after a
// dropped connection or a 5xx, ask how much arrived and send the rest.
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import type { RenderEdl } from '@snipster/shared';
import { z } from 'zod';
import { YouTubeError } from '../errors.ts';
import type { Http } from '../http.ts';
import { apiError } from './api.ts';

const UPLOAD_URL =
  'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';
// People & Blogs is YouTube's default; Entertainment fits stream clips of any game or topic.
const CATEGORY_ENTERTAINMENT = '24';
const MAX_ATTEMPTS = 8;
const MAX_WAIT_MS = 60_000;

type Meta = RenderEdl['meta'];
// The video the Short was cut from: credited first in the description (creators' clipping rules).
export type Credit = {
  readonly title: string;
  readonly url: string;
  readonly channel: string | null;
};
type VideoText = { readonly meta: Meta; readonly credit: Credit; readonly ref: string };

// YouTube rejects a title or description with < or > (invalidTitle, invalidDescription), and stream
// titles often have them ("REACTS -> CLIPS"): the look-alike quotes keep the text readable.
const youtubeSafe = (text: string) => text.replaceAll('<', '‹').replaceAll('>', '›');

export function description({ meta, credit, ref }: VideoText): string {
  const source = credit.channel ? `${credit.channel} — ${credit.title}` : credit.title;
  return [
    `Credit: ${source}`,
    credit.url,
    '',
    meta.description,
    '',
    meta.hashtags.join(' '),
    '',
    `ref: ${ref}`,
  ]
    .map(youtubeSafe)
    .join('\n');
}

export function videoResource(text: VideoText & { readonly publishAt: string }) {
  return {
    snippet: {
      title: youtubeSafe(text.meta.title),
      description: description(text),
      tags: text.meta.hashtags.map((tag) => tag.replace(/^#/, '')),
      categoryId: CATEGORY_ENTERTAINMENT,
    },
    // publishAt only works on a private video; this is the only status Snipster uploads with.
    status: {
      privacyStatus: 'private',
      publishAt: text.publishAt,
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: false,
    },
  };
}

export type Video = {
  readonly file: string;
  readonly size: number;
  readonly resource: ReturnType<typeof videoResource>;
};

async function startSession(http: Http, token: string, video: Video): Promise<string> {
  const response = await http(UPLOAD_URL, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-type': 'video/mp4',
      'x-upload-content-length': String(video.size),
    },
    body: JSON.stringify(video.resource),
  });
  const session = response.headers.get('location');
  if (!response.ok || !session) {
    throw await apiError(response, 'YouTube upload start');
  }
  return session;
}

// The file from `offset` on.
const sendFrom = (http: Http, session: string, video: Video, offset: number) =>
  http(session, {
    method: 'PUT',
    headers: {
      'content-length': String(video.size - offset),
      'content-range': `bytes ${offset}-${video.size - 1}/${video.size}`,
    },
    body: Readable.toWeb(createReadStream(video.file, { start: offset })) as ReadableStream,
    duplex: 'half',
  } as RequestInit);

// How many bytes YouTube has (a 308 with "Range: bytes=0-N"), or the finished upload's answer.
const askStatus = (http: Http, session: string, video: Video) =>
  http(session, {
    method: 'PUT',
    headers: { 'content-length': '0', 'content-range': `bytes */${video.size}` },
  });

const received = (response: Response) =>
  Number(/bytes=0-(\d+)/.exec(response.headers.get('range') ?? '')?.[1] ?? -1) + 1;

const UploadedSchema = z.object({ id: z.string() });
const done = (response: Response) => response.status === 200 || response.status === 201;

// The new video's id.
export async function uploadVideo(
  http: Http,
  token: string,
  video: Video,
  wait: (ms: number) => Promise<void>,
): Promise<string> {
  const session = await startSession(http, token, video);
  let response = await sendFrom(http, session, video, 0).catch(() => null);
  for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) {
    if (response && done(response)) {
      return UploadedSchema.parse(await response.json()).id;
    }
    if (response && response.status !== 308 && response.status < 500) {
      throw await apiError(response, 'YouTube upload');
    }
    await wait(Math.min(1000 * 2 ** attempt, MAX_WAIT_MS));
    const status = await askStatus(http, session, video).catch(() => null);
    response =
      status && status.status === 308
        ? await sendFrom(http, session, video, received(status)).catch(() => null)
        : status;
  }
  throw new YouTubeError(
    `YouTube upload of ${video.file} kept failing after ${MAX_ATTEMPTS} tries`,
  );
}
