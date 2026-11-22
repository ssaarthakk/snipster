// yt-dlp: the official GitHub build (win_exe), which updates itself from GitHub. YouTube changes
// break it now and then until a new release, so a failed download updates it and tries again, then
// moves to the nightly build (YouTube fixes land there days earlier). The daemon's daily check goes
// back to the newest stable build, so a nightly lasts a day at most (Phase 10). Some errors have a
// way around them with no update: YouTube's bot check is answered with its mobile web client, and
// an HLS playlist yt-dlp's own downloader rejects is read with ffmpeg instead. A timeout or a gone
// video is not retried. A lost connection is the network, not yt-dlp: it waits and tries again,
// with no update. A 429 is YouTube blocking this address for a while: the job waits and resumes
// later (RateLimitError). FAILURES below is the whole list.
import { kickSource } from './discovery/kick.ts';
import { RateLimitError } from './errors.ts';
import type { Http } from './http.ts';
import { type RunOptions, runChecked } from './proc.ts';
import type { WorkerContext } from './worker.ts';

// `http` reads Kick's video API (fetch when left out).
export type YtDlpContext = Pick<WorkerContext, 'run' | 'ytDlp' | 'log'> & { readonly http?: Http };

const MINUTE = 60_000;
const NETWORK_WAITS_MS = [30_000, 2 * 60_000, 5 * 60_000];
const UPDATES = [['-U'], ['--update-to', 'nightly']] as const;

// What a failed run's output means. A fallback runs once more with `args` and no update;
// `updateHelps` says whether an update is still worth trying when that run fails too.
type Fallback = {
  readonly kind: 'fallback';
  readonly args: readonly string[];
  readonly updateHelps: boolean;
};
type Failure = Fallback | { readonly kind: 'network' | 'rate-limit' | 'hopeless' | 'broken' };

// The first match wins.
const FAILURES: readonly (readonly [RegExp, Failure])[] = [
  // A failure after the mobile client is usually a YouTube change, which an update does fix.
  [
    /confirm you.re not a bot/i,
    {
      kind: 'fallback',
      args: ['--extractor-args', 'youtube:player_client=mweb'],
      updateHelps: true,
    },
  ],
  // A Twitch VOD whose encoding changed mid-stream has a second init segment partway through its
  // playlist. yt-dlp's own HLS downloader refuses it (yt-dlp#10878, open since 2024) and no update
  // fixes that; ffmpeg reads it (2026-11-21, ~14x realtime for audio).
  [
    /Initialization fragment found after media fragments/,
    { kind: 'fallback', args: ['--downloader', 'ffmpeg'], updateHelps: false },
  ],
  // e.g. "Connection to usher.ttvnw.net timed out" (Twitch, 2026-10-20): the job failed at once.
  [
    /TransportError|Connection to \S+ timed out|connection (refused|reset)|getaddrinfo/i,
    { kind: 'network' },
  ],
  // 2026-10-20: a 429 made each update and retry hit YouTube again, then failed the job anyway.
  [/HTTP Error 429/, { kind: 'rate-limit' }],
  // No update brings these back: retrying only wastes hours (our own timeout) or quota. A deleted
  // Kick VOD moved yt-dlp to nightly for days (2026-11-17).
  [
    /timed out after|video unavailable|private video|members-only|has been removed|Requested resource not found/i,
    { kind: 'hopeless' },
  ],
];

const classify = (text: string): Failure =>
  FAILURES.find(([pattern]) => pattern.test(text))?.[1] ?? { kind: 'broken' };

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

// The daily check: the newest stable build (also leaving a nightly one a failure moved to). Plain
// `stable` never leaves a nightly, whose version is higher ("up to date", 2026-11-17 to 11-21); a
// tag (`@latest`) makes yt-dlp go to that exact build.
export const updateYtDlp = (ctx: YtDlpContext) => updateOnce(ctx, ['--update-to', 'stable@latest']);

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

// Where a download is in its retries. Network waits start over after each update; a fallback
// applies to the next run only.
type Retries = {
  readonly waits: number;
  readonly updates: number;
  readonly fallback: Fallback | null;
};

// After a failed run: waits or updates as needed and returns the next run's retries, or throws to
// give up.
async function afterFailure(ctx: YtDlpContext, error: unknown, retries: Retries): Promise<Retries> {
  const { waits, updates, fallback: tried } = retries;
  const text = String(error);
  const failure = classify(text);
  if (failure.kind === 'fallback' && !tried) {
    return { waits, updates, fallback: failure };
  }
  if (failure.kind === 'rate-limit') {
    throw new RateLimitError(`YouTube is rate-limiting downloads (429); waiting: ${text}`);
  }
  const wait = NETWORK_WAITS_MS[waits];
  if (failure.kind === 'network' && wait !== undefined) {
    ctx.log(`yt-dlp lost the connection; trying again in ${wait / 1000} s: ${text}`);
    await new Promise((resolve) => setTimeout(resolve, wait));
    return { waits: waits + 1, updates, fallback: null };
  }
  const update = UPDATES[updates];
  const updateHelps =
    failure.kind !== 'network' && failure.kind !== 'hopeless' && tried?.updateHelps !== false;
  if (!(update && updateHelps)) {
    throw error;
  }
  ctx.log(`yt-dlp failed, running yt-dlp ${update.join(' ')} and trying again: ${text}`);
  await updateOnce(ctx, update);
  return { waits: 0, updates: updates + 1, fallback: null };
}

export async function runYtDlp(
  ctx: YtDlpContext,
  pageArgs: readonly string[],
  options: RunOptions,
) {
  const args = await withKickSource(ctx, pageArgs);
  let retries: Retries = { waits: 0, updates: 0, fallback: null };
  for (;;) {
    await updating;
    const runArgs = [...(retries.fallback?.args ?? []), ...args];
    try {
      return await runChecked(ctx.run, ctx.ytDlp, runArgs, options);
    } catch (error) {
      retries = await afterFailure(ctx, error, retries);
    }
  }
}
