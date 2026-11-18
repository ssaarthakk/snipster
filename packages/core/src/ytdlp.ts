// yt-dlp: the official GitHub build (win_exe), which updates itself from GitHub. YouTube changes
// break it now and then until a new release, so a failed download updates it and tries again, then
// moves to the nightly build (YouTube fixes land there days earlier). The daemon's daily check goes
// back to the newest stable build, so a nightly lasts a day at most (Phase 10). YouTube's bot check
// is answered with its mobile web client instead; a timeout or a gone video is not retried. A lost
// connection is the network, not yt-dlp: it waits and tries again, with no update. A 429 is YouTube
// blocking this address for a while: the job waits and resumes later (RateLimitError).
import { kickSource } from './discovery/kick.ts';
import { RateLimitError } from './errors.ts';
import type { Http } from './http.ts';
import { type RunOptions, runChecked } from './proc.ts';
import type { WorkerContext } from './worker.ts';

// `http` reads Kick's video API (fetch when left out).
export type YtDlpContext = Pick<WorkerContext, 'run' | 'ytDlp' | 'log'> & { readonly http?: Http };

const MINUTE = 60_000;
const BOT_CHECK = /confirm you.re not a bot/i;
const MOBILE_WEB = ['--extractor-args', 'youtube:player_client=mweb'];
// No update brings these back: retrying only wastes hours (our own timeout) or quota.
const HOPELESS = /timed out after|video unavailable|private video|members-only|has been removed/i;
// e.g. "Connection to usher.ttvnw.net timed out" (Twitch, 2026-10-20): the job failed at once.
const NETWORK =
  /TransportError|Connection to \S+ timed out|connection (refused|reset)|getaddrinfo/i;
// 2026-10-20: a 429 made each update and retry hit YouTube again, then failed the job anyway.
const RATE_LIMIT = /HTTP Error 429/;
const NETWORK_WAITS_MS = [30_000, 2 * 60_000, 5 * 60_000];
const UPDATES = [['-U'], ['--update-to', 'nightly']] as const;

// yt-dlp's last line of output: the saved file (--print after_move:filepath), or '' for none.
export const lastLine = (stdout: string) => stdout.trim().split('\n').at(-1)?.trim() ?? '';

// One update at a time: sections download in parallel, and two updates would fight over the exe.
// A download waits for a running update, so it never starts the exe while it's being replaced.
let updating: Promise<void> | null = null;

async function updateOnce(ctx: YtDlpContext, args: readonly string[]): Promise<void> {
  await updating;
  updating ??= (async () => {
    try {
      const result = await ctx.run(ctx.ytDlp, args, { timeoutMs: 5 * MINUTE });
      ctx.log(`yt-dlp ${args.join(' ')}: ${lastLine(result.stdout) || `exit ${result.code}`}`);
    } catch (error) {
      // The download's own error is what matters; a failed update is only logged.
      ctx.log(`yt-dlp ${args.join(' ')} failed: ${String(error)}`);
    } finally {
      updating = null;
    }
  })();
  return updating;
}

// The daily check: the newest stable build (also leaving a nightly one a failure moved to).
export const updateYtDlp = (ctx: YtDlpContext) => updateOnce(ctx, ['--update-to', 'stable']);

// A Kick VOD link becomes its HLS link (yt-dlp's kick:vod is broken: discovery/kick.ts). If Kick's
// API fails too, the link stays, so a yt-dlp fix still works.
async function withKickSource(ctx: YtDlpContext, args: readonly string[]): Promise<string[]> {
  return Promise.all(
    args.map(async (arg) => {
      try {
        return (await kickSource(ctx.http ?? fetch, arg)) ?? arg;
      } catch (error) {
        ctx.log(`Kick's video API failed, so yt-dlp reads the VOD page: ${String(error)}`);
        return arg;
      }
    }),
  );
}

export async function runYtDlp(
  ctx: YtDlpContext,
  pageArgs: readonly string[],
  options: RunOptions,
) {
  const args = await withKickSource(ctx, pageArgs);
  const once = async () => {
    await updating;
    return runChecked(ctx.run, ctx.ytDlp, args, options).catch((error: unknown) => {
      if (!BOT_CHECK.test(String(error))) {
        throw error;
      }
      return runChecked(ctx.run, ctx.ytDlp, [...MOBILE_WEB, ...args], options);
    });
  };
  const attempt = async () => {
    for (const wait of NETWORK_WAITS_MS) {
      try {
        return await once();
      } catch (error) {
        const text = String(error);
        if (!NETWORK.test(text)) {
          throw error;
        }
        ctx.log(`yt-dlp lost the connection; trying again in ${wait / 1000} s: ${text}`);
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
    return once();
  };
  for (const update of UPDATES) {
    try {
      return await attempt();
    } catch (error) {
      const text = String(error);
      if (RATE_LIMIT.test(text)) {
        throw new RateLimitError(`YouTube is rate-limiting downloads (429); waiting: ${text}`);
      }
      if (HOPELESS.test(text) || NETWORK.test(text)) {
        throw error;
      }
      ctx.log(
        `yt-dlp failed, running yt-dlp ${update.join(' ')} and trying again: ${String(error)}`,
      );
      await updateOnce(ctx, update);
    }
  }
  return attempt();
}
