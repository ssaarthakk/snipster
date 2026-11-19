// A past YouTube stream's chat replay (Phase 15), from yt-dlp's `live_chat` subtitles: one JSON line
// per chat action, each with its VOD offset. A video without a replay gives no file, so no chat.
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Chat, NO_CHAT, parseJson } from '@snipster/shared';
import { z } from 'zod';
import { runYtDlp, type YtDlpContext } from '../ytdlp.ts';

const MINUTE = 60_000;
// What viewers typed; memberships, gifts and tickers are not reactions.
const TYPED = ['liveChatTextMessageRenderer', 'liveChatPaidMessageRenderer'];

const LineSchema = z.object({
  replayChatItemAction: z.object({
    videoOffsetTimeMsec: z.coerce.number(),
    actions: z.array(
      z.object({
        addChatItemAction: z.object({ item: z.record(z.string(), z.unknown()) }).optional(),
      }),
    ),
  }),
});

// Messages per whole VOD second, from each message's offset in seconds.
function chatRate(offsetsS: readonly number[]): Chat {
  // reduce, not Math.max(...): a busy stream has more messages than a call takes arguments.
  const last = offsetsS.reduce((max, at) => Math.max(max, at), -1);
  const rate: number[] = Array.from({ length: Math.floor(last) + 1 }, () => 0);
  for (const at of offsetsS) {
    const second = Math.floor(at);
    rate[second] = (rate[second] ?? 0) + 1;
  }
  return { rate };
}

function typedOffsets(text: string): number[] {
  return text
    .split('\n')
    .filter((line) => line.trim())
    .flatMap((line) => {
      const { videoOffsetTimeMsec, actions } = LineSchema.parse(
        JSON.parse(line),
      ).replayChatItemAction;
      const typed = actions.filter((a) => TYPED.some((k) => a.addChatItemAction?.item[k]));
      return typed.map(() => videoOffsetTimeMsec / 1000);
    });
}

// A 4 h stream's replay is ~45 MB and took 3 min (2026-11-17); it is read once, then deleted.
export async function youtubeVodChat(ctx: YtDlpContext, url: string): Promise<Chat> {
  const dir = await mkdtemp(join(tmpdir(), 'snipster-chat-'));
  try {
    const args = ['--skip-download', '--write-subs', '--sub-langs', 'live_chat', '-o', 'chat', url];
    await runYtDlp(ctx, ['--no-playlist', ...args], { cwd: dir, timeoutMs: 30 * MINUTE });
    const file = join(dir, 'chat.live_chat.json');
    return existsSync(file) ? chatRate(typedOffsets(await readFile(file, 'utf8'))) : NO_CHAT;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const LiveActionSchema = z.looseObject({
  addChatItemAction: z.looseObject({ item: z.record(z.string(), z.unknown()) }).optional(),
});
const LiveLineSchema = z.looseObject({
  replayChatItemAction: z.looseObject({ actions: z.array(LiveActionSchema) }),
});
const RendererSchema = z.looseObject({ timestampUsec: z.coerce.number() });

// A live stream's chat line from yt-dlp (15c): each typed message's wall time (epoch ms). A line
// that is not JSON (cut off mid-write) or lacks the expected shape counts nothing: one bad line must
// not stop that minute's watch of the stream.
export function liveChatTimes(line: string): number[] {
  const parsed = parseJson(line, LiveLineSchema);
  if ('error' in parsed) {
    return [];
  }
  return parsed.data.replayChatItemAction.actions.flatMap((action) => {
    const item = action.addChatItemAction?.item ?? {};
    const kind = TYPED.find((k) => item[k]);
    if (!kind) {
      return [];
    }
    const renderer = RendererSchema.safeParse(item[kind]);
    return [renderer.success ? renderer.data.timestampUsec / 1000 : Date.now()];
  });
}
