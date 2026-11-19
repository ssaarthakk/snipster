// Live chat, counted per wall second (15c). No logins: Twitch's anonymous IRC (Node's built-in
// WebSocket), Kick's chat history API polled, and YouTube's chat through yt-dlp, which follows a
// live stream's chat into a file as it comes.
import { existsSync, rmSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { type Http, kickLatestChat, liveChatTimes, runProcess } from '@snipster/core';

export type Reader = { readonly alive: () => boolean; readonly close: () => void };
// Called with each message's wall time (epoch ms).
type OnMessage = (atMs: number) => void;

const TWITCH_IRC = 'wss://irc-ws.chat.twitch.tv:443';

export function twitchChat(login: string, onMessage: OnMessage): Reader {
  const ws = new WebSocket(TWITCH_IRC);
  ws.addEventListener('open', () => {
    ws.send(`NICK justinfan${Math.floor(10_000 + Math.random() * 80_000)}`);
    ws.send(`JOIN #${login.toLowerCase()}`);
  });
  ws.addEventListener('message', (event) => {
    for (const line of String(event.data).split('\r\n')) {
      if (line.startsWith('PING')) {
        ws.send('PONG :tmi.twitch.tv');
      } else if (line.includes(' PRIVMSG #')) {
        onMessage(Date.now());
      }
    }
  });
  return {
    alive: () => ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN,
    close: () => ws.close(),
  };
}

// Polled every few seconds. ponytail: a page holds 25 messages; when all are new the rest of the
// gap is filled at the page's rate, so a busy chat still spikes (Centrifugo socket if this misses).
const KICK_POLL_MS = 3000;
const KICK_PAGE = 25;

export function kickChat(http: Http, channelId: number, onMessage: OnMessage): Reader {
  const seen = new Set<string>();
  let alive = true;
  let last = Date.now();
  const poll = async () => {
    const page = await kickLatestChat(http, channelId);
    const fresh = page.filter((m) => !seen.has(m.id));
    for (const m of fresh) {
      seen.add(m.id);
      onMessage(m.atMs);
    }
    const now = Date.now();
    const times = page.map((m) => m.atMs);
    const spanS = (Math.max(...times) - Math.min(...times)) / 1000;
    if (page.length === KICK_PAGE && fresh.length === KICK_PAGE && spanS > 0) {
      const missed = Math.round(((now - last) / 1000) * (KICK_PAGE / spanS)) - KICK_PAGE;
      for (let i = 0; i < missed; i++) {
        onMessage(now);
      }
    }
    last = now;
    if (seen.size > 5000) {
      seen.clear();
      for (const m of page) {
        seen.add(m.id);
      }
    }
  };
  const timer = setInterval(() => {
    poll().catch((error: unknown) =>
      process.stderr.write(`kick chat: ${String(error)}
`),
    );
  }, KICK_POLL_MS);
  return {
    alive: () => alive,
    close: () => {
      alive = false;
      clearInterval(timer);
    },
  };
}

const CHAT_FILES = ['chat.live_chat.json.part', 'chat.live_chat.json'];

// yt-dlp writes the chat to `chat.live_chat.json(.part)`; each tick reads what it added since.
// A reader starts from an empty folder: the last one's file would be read again from its start, and
// every message in it counted twice.
export function youtubeChat(ytDlp: string, url: string, dir: string, onMessage: OnMessage) {
  for (const name of CHAT_FILES) {
    // The last reader's yt-dlp, just stopped, can hold its file a moment longer (Windows).
    rmSync(join(dir, name), { force: true, maxRetries: 3, retryDelay: 100 });
  }
  const controller = new AbortController();
  let alive = true;
  const args = [
    '--quiet',
    '--no-progress',
    '--skip-download',
    '--write-subs',
    '--sub-langs',
    'live_chat',
  ];
  void runProcess(ytDlp, [...args, '-o', 'chat', url], { cwd: dir, signal: controller.signal })
    .catch((error: unknown) => process.stderr.write(`live chat: ${String(error)}\n`))
    .finally(() => {
      alive = false;
    });
  let offset = 0;
  const read = async () => {
    const file = CHAT_FILES.map((name) => join(dir, name)).find(existsSync);
    if (!file) {
      return;
    }
    const handle = await open(file, 'r');
    try {
      const { size } = await handle.stat();
      const buffer = Buffer.alloc(Math.max(0, size - offset));
      await handle.read(buffer, 0, buffer.length, offset);
      const text = buffer.toString('utf8');
      const complete = text.lastIndexOf('\n') + 1;
      offset += Buffer.byteLength(text.slice(0, complete));
      for (const line of text
        .slice(0, complete)
        .split('\n')
        .filter((l) => l.trim())) {
        for (const at of liveChatTimes(line)) {
          onMessage(at);
        }
      }
    } finally {
      await handle.close();
    }
  };
  return {
    alive: () => alive,
    close: () => controller.abort(),
    read,
  };
}
