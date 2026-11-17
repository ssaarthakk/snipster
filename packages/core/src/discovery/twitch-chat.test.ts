import { describe, expect, it } from 'vitest';
import { TwitchError } from '../errors.ts';
import { fakeHttp, jsonFixture, reply } from '../fake-http.ts';
import { twitchVodChat } from './twitch-chat.ts';

// The fixture VOD is 300 s. Chat pages by offset: a real quiet page (59 messages, 36 s → 147 s),
// then a busy one (59 messages in 1.475 s at 147 s), then nothing after 157 s.
const PAGES = new Map([
  [0, 'twitch/comments-quiet.json'],
  [147, 'twitch/comments-busy.json'],
  [157, 'twitch/comments-end.json'],
]);

const twitch = (comments = (offset: number) => PAGES.get(offset)) =>
  fakeHttp((request) => {
    const body = JSON.parse(request.body);
    if (body.query) {
      return jsonFixture('twitch/gql-video.json');
    }
    const page = comments(body.variables.contentOffsetSeconds);
    return page ? jsonFixture(page) : reply('', 500);
  });

describe('twitchVodChat', () => {
  it('does count each message in its second, re-reading the last second of a quiet page', async () => {
    const { http, requests } = twitch();
    const { rate } = await twitchVodChat(http, '2930897320');
    expect(rate).toHaveLength(300);
    // The quiet page's 58 messages before 147 s; its one at 147 s is read again with the next page.
    expect(rate.slice(0, 147).reduce((sum, n) => sum + n, 0)).toBe(58);
    expect(rate[36]).toBeGreaterThan(0);
    expect(requests.filter((r) => JSON.parse(r.body).operationName)).toHaveLength(3);
  });

  it('does fill and skip 10 s at the page’s rate when chat outran a page', async () => {
    const { rate } = await twitchVodChat(twitch().http, '2930897320');
    expect(rate.slice(147, 157)).toEqual(Array(10).fill(40));
    expect(rate.slice(157).every((n) => n === 0)).toBe(true);
  });

  it('does throw a Twitch error when Twitch asks for an integrity token', async () => {
    const blocked = twitch(() => 'twitch/comments-integrity.json').http;
    await expect(twitchVodChat(blocked, '2930897320')).rejects.toThrow(TwitchError);
  });
});
