import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fixture } from '../fake-http.ts';
import type { Runner } from '../proc.ts';
import { stepContext } from '../steps/test-job.ts';
import { liveChatTimes, youtubeVodChat } from './youtube-chat.ts';

const VOD = 'https://www.youtube.com/watch?v=SfcOKSyA_B4';

// yt-dlp writes the chat replay it finds into its working folder; null: the video has none.
function ytDlp(chat: string | null) {
  const dirs: string[] = [];
  const calls: string[][] = [];
  const run: Runner = async (command, args, options) => {
    calls.push([command, ...args]);
    const dir = options?.cwd ?? '';
    dirs.push(dir);
    if (chat !== null) {
      writeFileSync(join(dir, 'chat.live_chat.json'), chat);
    }
    return { code: 0, stdout: '', stderr: '' };
  };
  return { run, calls, dirs };
}

describe('youtubeVodChat', () => {
  it('does count the typed and paid messages in each second of a recorded replay', async () => {
    const { run, calls } = ytDlp(fixture('youtube/live-chat.jsonl'));
    const { rate } = await youtubeVodChat(stepContext(run), VOD);
    // Text at 60, 64, 64 and 288 s, a paid message at 616 s; the membership at 52 s is not chat.
    expect(rate).toHaveLength(617);
    expect([rate[52], rate[60], rate[64], rate[288], rate[616]]).toEqual([0, 1, 2, 1, 1]);
    expect(rate.reduce((sum, n) => sum + n, 0)).toBe(5);
    expect(calls[0]).toEqual(expect.arrayContaining(['--skip-download', 'live_chat', VOD]));
  });

  it('does find no chat when the video has no chat replay, and leaves no temp folder', async () => {
    const { run, dirs } = ytDlp(null);
    expect(await youtubeVodChat(stepContext(run), VOD)).toEqual({ rate: [] });
    expect(dirs.some(existsSync)).toBe(false);
  });
});

describe('liveChatTimes', () => {
  // One typed message, as yt-dlp writes a live stream's chat (its time in microseconds).
  const typed = (timestampUsec: string) =>
    JSON.stringify({
      replayChatItemAction: {
        actions: [
          { addChatItemAction: { item: { liveChatTextMessageRenderer: { timestampUsec } } } },
        ],
      },
    });

  it('does give each typed message’s wall time in ms', () => {
    expect(liveChatTimes(typed('1795032986000000'))).toEqual([1795032986000]);
  });

  it('does count nothing for a line that is not JSON, or has another shape', () => {
    expect(liveChatTimes('{"replayChatItemAction": {"actions": [')).toEqual([]);
    expect(liveChatTimes('{"other": true}')).toEqual([]);
  });
});
