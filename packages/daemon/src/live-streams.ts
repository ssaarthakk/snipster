// Is a source live in the focus game now (15c)? Twitch by its stream's game (or title), Kick by
// its stream's category (or title), YouTube by its live page's title.
import {
  isFocus,
  kickLive,
  kickSlug,
  type TwitchAuth,
  twitchGameId,
  twitchLive,
  twitchLogin,
  twitchUserId,
  type YtDlpContext,
  youtubeLive,
} from '@snipster/core';
import type { FocusGame, Source } from '@snipster/shared';
import type { WebDeps } from './alerts.ts';
import { kickChat, type Reader, twitchChat, youtubeChat } from './live-chat.ts';
import { externalId, twitchAuth } from './source-videos.ts';

type OnMessage = (atMs: number) => void;
type ChatReader = Reader & { readonly read?: () => Promise<void> };

// A stream that is live now: its page (what yt-dlp records) and how to read its chat.
export type LiveStream = {
  readonly url: string;
  readonly title: string;
  readonly viewers: number;
  // YouTube hands out a sample of a big live chat (about 5 a second), which flattens its spikes.
  readonly sampledChat?: true;
  readonly chat: (onMessage: OnMessage, dir: string) => ChatReader;
};

type StreamDeps = WebDeps & { readonly ytDlp: YtDlpContext };

// No focus game: every live stream counts.
function inFocus(focus: FocusGame, title: string, category = ''): boolean {
  if (!focus.twitchName && !focus.titleWords.length) {
    return true;
  }
  const named =
    focus.twitchName !== '' && category.toLowerCase().includes(focus.twitchName.toLowerCase());
  return named || isFocus(title, [], { titleWords: focus.titleWords, gameId: null });
}

// Twitch game ids don't change; looked up once per name.
const gameIds = new Map<string, string | null>();

async function gameIdOf(deps: StreamDeps, auth: TwitchAuth, name: string) {
  if (!gameIds.has(name)) {
    gameIds.set(name, await twitchGameId(deps.http, auth, name));
  }
  return gameIds.get(name) ?? null;
}

async function twitchStream(deps: StreamDeps, source: Source, login: string, focus: FocusGame) {
  const auth = await twitchAuth(deps);
  if (!auth) {
    return null;
  }
  const userId = await externalId(deps, source, () => twitchUserId(deps.http, auth, login));
  const stream = await twitchLive(deps.http, auth, userId);
  if (!stream) {
    return null;
  }
  const gameId = focus.twitchName ? await gameIdOf(deps, auth, focus.twitchName) : null;
  const ok = (gameId !== null && stream.gameId === gameId) || inFocus(focus, stream.title);
  return ok
    ? {
        url: `https://www.twitch.tv/${login}`,
        title: stream.title,
        viewers: stream.viewers,
        chat: (on: OnMessage) => twitchChat(login, on),
      }
    : null;
}

async function kickStream(deps: StreamDeps, slug: string, focus: FocusGame) {
  const stream = await kickLive(deps.http, slug);
  if (!stream || !inFocus(focus, stream.title, stream.categories.join(' '))) {
    return null;
  }
  return {
    url: `https://kick.com/${slug}`,
    title: stream.title,
    viewers: stream.viewers,
    chat: (on: OnMessage) => kickChat(deps.http, stream.channelId, on),
  };
}

async function youtubeStream(deps: StreamDeps, channelUrl: string, focus: FocusGame) {
  const stream = await youtubeLive(deps.http, channelUrl);
  if (!stream || !inFocus(focus, stream.title)) {
    return null;
  }
  return {
    url: stream.url,
    title: stream.title,
    viewers: stream.viewers,
    sampledChat: true as const,
    chat: (on: OnMessage, dir: string) => youtubeChat(deps.ytDlp.ytDlp, stream.url, dir, on),
  };
}

export async function liveStream(
  deps: StreamDeps,
  source: Source,
  focus: FocusGame,
): Promise<LiveStream | null> {
  const url = source.channelUrl ?? '';
  const login = twitchLogin(url);
  if (login) {
    return twitchStream(deps, source, login, focus);
  }
  const slug = kickSlug(url);
  return slug ? kickStream(deps, slug, focus) : youtubeStream(deps, url, focus);
}
