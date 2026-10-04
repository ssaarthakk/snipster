import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { QuotaExceededError, UploadLimitError, YouTubeError } from '../errors.ts';
import { fakeHttp, jsonFixture, type Request, reply } from '../fake-http.ts';
import { description, uploadVideo, videoResource } from './upload.ts';

const meta = {
  title: 'xQc Gets The Most Unhinged Heist Briefing Ever 😭',
  description: 'The crew explains the plan.',
  hashtags: ['#shorts', '#xqc'],
};
const credit = {
  title: 'GTA and react',
  url: 'https://www.twitch.tv/videos/2882100152',
  channel: 'xQc',
};

describe('description', () => {
  it('credits the source first and ends with the ref', () => {
    const text = description({ meta, credit, ref: 'sn-1a2b3c4d' });
    expect(text.split('\n').slice(0, 2)).toEqual([
      'Credit: xQc — GTA and react',
      'https://www.twitch.tv/videos/2882100152',
    ]);
    expect(text).toContain('#shorts #xqc');
    expect(text.trim().endsWith('ref: sn-1a2b3c4d')).toBe(true);
  });
});

describe('the text YouTube accepts', () => {
  it('replaces angle brackets, which YouTube rejects, when the stream title has them', () => {
    const resource = videoResource({
      meta: { ...meta, title: 'Chat <3 xQc', description: 'He said -> no' },
      credit: { ...credit, title: '[638/730] 🔴 REACTS -> CLIPS -> GAMING 🔴' },
      ref: 'sn-1',
      publishAt: '2026-10-04T13:30:00.000Z',
    });
    const { title, description: text } = resource.snippet;
    expect(`${title}${text}`).not.toMatch(/[<>]/);
    expect(text).toContain('REACTS -› CLIPS -› GAMING');
    expect(title).toBe('Chat ‹3 xQc');
  });
});

describe('videoResource', () => {
  it('is always private with a publish time, not for kids, not synthetic', () => {
    const resource = videoResource({
      meta,
      credit,
      ref: 'sn-1',
      publishAt: '2026-10-04T13:30:00.000Z',
    });
    expect(resource.status).toEqual({
      privacyStatus: 'private',
      publishAt: '2026-10-04T13:30:00.000Z',
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: false,
    });
    expect(resource.snippet.title).toBe(meta.title);
    expect(resource.snippet.tags).toEqual(['shorts', 'xqc']);
  });
});

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A 1000-byte "video".
function video() {
  const dir = mkdtempSync(join(tmpdir(), 'snipster-upload-'));
  dirs.push(dir);
  const file = join(dir, '01.mp4');
  writeFileSync(file, Buffer.alloc(1000, 7));
  const resource = videoResource({ meta, credit, ref: 'sn-1', publishAt: '2026-10-04T13:30:00Z' });
  return { file, size: 1000, resource };
}

const SESSION = 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc';
const noWait = async () => {};

// Starts a session; each PUT gets the next answer from `puts`.
function youtube(puts: ((request: Request) => Response)[]) {
  return fakeHttp((request) => {
    if (request.method === 'POST') {
      return reply('', 200, { location: SESSION });
    }
    return puts.shift()?.(request);
  });
}

describe('uploadVideo', () => {
  it('starts a resumable session and uploads the file in one PUT', async () => {
    const { http, requests } = youtube([() => jsonFixture('youtube/upload-done.json', 201)]);
    expect(await uploadVideo(http, 'token', video(), noWait)).toBe('newVideo001');
    const [start, put] = requests;
    expect(start?.url.searchParams.get('uploadType')).toBe('resumable');
    expect(start?.headers.get('x-upload-content-length')).toBe('1000');
    expect(JSON.parse(start?.body ?? '{}').status.privacyStatus).toBe('private');
    expect(put?.body).toHaveLength(1000);
  });

  it('asks where an interrupted upload stopped and sends the rest', async () => {
    const { http, requests } = youtube([
      () => reply('', 503),
      () => reply('', 308, { range: 'bytes=0-399' }),
      () => jsonFixture('youtube/upload-done.json', 200),
    ]);
    expect(await uploadVideo(http, 'token', video(), noWait)).toBe('newVideo001');
    const [, , status, rest] = requests;
    expect(status?.headers.get('content-range')).toBe('bytes */1000');
    expect(rest?.headers.get('content-range')).toBe('bytes 400-999/1000');
    expect(rest?.body).toHaveLength(600);
  });

  it('gives up after repeated server errors', async () => {
    const failing = Array.from({ length: 20 }, () => () => reply('', 503));
    await expect(uploadVideo(youtube(failing).http, 'token', video(), noWait)).rejects.toThrow(
      YouTubeError,
    );
  });

  it('stops for the day when the quota is used up, and for the channel at its upload limit', async () => {
    const quota = fakeHttp(() => jsonFixture('youtube/quota-exceeded.json', 403)).http;
    const limit = fakeHttp(() => jsonFixture('youtube/upload-limit.json', 400)).http;
    await expect(uploadVideo(quota, 'token', video(), noWait)).rejects.toThrow(QuotaExceededError);
    await expect(uploadVideo(limit, 'token', video(), noWait)).rejects.toThrow(UploadLimitError);
  });
});
