import { describe, expect, it } from 'vitest';
import { fixture } from '../fake-http.ts';
import type { RunResult } from '../proc.ts';
import { type MetadataDeps, youTubeMetadata } from './metadata.ts';

const info = JSON.stringify({ title: 'Stream', description: 'desc', uploader: 'Someone' });
const rateLimited: RunResult = {
  code: 1,
  stdout: '',
  stderr: 'ERROR: HTTP Error 429: Too Many Requests',
};
const botCheck: RunResult = {
  code: 1,
  stdout: '',
  stderr: "ERROR: [youtube] x: Sign in to confirm you're not a bot.",
};
const oEmbed = { title: 'Zelda part 5', author_name: 'Mori Calliope Ch. hololive' };

// Answers each yt-dlp call from the list in order; records waits and oEmbed requests.
function scripted(answers: RunResult[], oEmbedAnswer: unknown = oEmbed) {
  const waits: number[] = [];
  const requested: string[] = [];
  const ctx = {
    run: async () => answers.shift() ?? { code: 1, stdout: '', stderr: 'no more answers' },
    workerDir: '',
    ytDlp: 'yt-dlp',
    log: () => {},
  };
  const deps: MetadataDeps = {
    sleep: async (seconds) => {
      waits.push(seconds);
    },
    getJson: async (url) => {
      requested.push(url);
      if (oEmbedAnswer instanceof Error) {
        throw oEmbedAnswer;
      }
      return oEmbedAnswer;
    },
  };
  return { ctx, deps, waits, requested };
}

describe('youTubeMetadata', () => {
  it('waits and retries while YouTube rate-limits the request', async () => {
    const { ctx, deps, waits } = scripted([rateLimited, { code: 0, stdout: info, stderr: '' }]);
    const metadata = await youTubeMetadata(ctx, 'https://youtu.be/x', deps);
    expect(metadata).toMatchObject({ title: 'Stream', channel: 'Someone' });
    expect(waits).toEqual([20]);
  });

  it('falls back to oEmbed for title and channel when YouTube blocks yt-dlp', async () => {
    const { ctx, deps, requested } = scripted([botCheck]);
    const metadata = await youTubeMetadata(ctx, 'https://www.youtube.com/watch?v=x', deps);
    expect(metadata).toEqual({
      title: 'Zelda part 5',
      description: '',
      channel: 'Mori Calliope Ch. hololive',
      uploadDate: null,
    });
    expect(requested[0]).toContain('https://www.youtube.com/oembed?format=json&url=');
  });

  it('uses oEmbed after the rate-limit retries run out', async () => {
    const { ctx, deps, waits } = scripted([rateLimited, rateLimited, rateLimited]);
    await expect(youTubeMetadata(ctx, 'https://youtu.be/x', deps)).resolves.toMatchObject({
      title: 'Zelda part 5',
    });
    expect(waits).toEqual([20, 60]);
  });

  it('does not use oEmbed for other sites', async () => {
    const { ctx, deps, requested } = scripted([rateLimited, rateLimited, rateLimited]);
    await expect(youTubeMetadata(ctx, 'https://www.twitch.tv/videos/1', deps)).rejects.toThrow(
      '429',
    );
    expect(requested).toEqual([]);
  });

  it('fails when oEmbed fails too', async () => {
    const { ctx, deps } = scripted([botCheck], new Error('oEmbed answered 404'));
    await expect(youTubeMetadata(ctx, 'https://youtu.be/x', deps)).rejects.toThrow('404');
  });
});

describe('youTubeMetadata on a Kick VOD', () => {
  it('does read the stream’s title and channel from Kick’s video API, not yt-dlp', async () => {
    const kickVideo = JSON.parse(fixture('kick/video.json'));
    const { ctx, deps, requested } = scripted([], kickVideo);
    const url = 'https://kick.com/streamer/videos/903f5775-8dd3-47b2-bcfb-d2d018e677d7';
    expect(await youTubeMetadata(ctx, url, deps)).toEqual({
      title: 'GTA 6 RP day 3',
      description: '',
      startedAt: Date.parse('2026-11-11T20:00:00Z') / 1000,
      channel: 'Streamer',
      uploadDate: '20261111',
    });
    expect(requested).toEqual([
      'https://kick.com/api/v1/video/903f5775-8dd3-47b2-bcfb-d2d018e677d7',
    ]);
  });
});
