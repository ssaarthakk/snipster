// The daemon's background loops (Phase 7): the poster and the evening summary every 5 minutes (a
// post is uploaded a day ahead, so minutes never matter), discovery as often as Settings say (every
// 6 hours by default, and once soon after the daemon starts), the disk check hourly, and (Phase 8)
// the stats pull and the weekly learning every 6 hours, and (Phase 10) the daily yt-dlp update. A
// loop never overlaps itself.
import { setTimeout } from 'node:timers/promises';
import { localZone, readSettings, runProcess, updateYtDlp } from '@snipster/core';
import type { WebDeps } from './alerts.ts';
import { deliveryTick } from './delivery.ts';
import { discoveryTick } from './discovery.ts';
import { liveOnly, liveTick } from './live.ts';
import { dataDir, jobDirOf, ytDlp } from './paths.ts';
import { postingTick } from './poster.ts';
import { statsTick } from './stats-pull.ts';
import { diskTick, summaryTick } from './summary.ts';

const POST_EVERY_MS = 5 * 60_000;
// How often the discovery loop looks at the clock; it checks sources only when one is due.
const DISCOVER_LOOK_MS = 15 * 60_000;
const HOUR_MS = 60 * 60_000;
const DISK_EVERY_MS = 60 * 60_000;
const STATS_EVERY_MS = 6 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const LIVE_EVERY_MS = 60_000;

// daemon.log is read after a bad night: each line says when it was written.
const stamped = (line: string) => `${new Date().toISOString()} ${line}\n`;

function runEvery(name: string, ms: number, tick: () => Promise<void>): void {
  let running = false;
  const run = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      await tick();
    } catch (error) {
      process.stderr.write(
        stamped(`${name}: ${error instanceof Error ? error.stack : String(error)}`),
      );
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(() => void run(), ms).unref();
}

// `base`: the database, the clock, the event stream and fetch, shared by every loop.
export function startLoops(base: WebDeps, wake: () => void, learn: () => Promise<void>): void {
  const poster = {
    ...base,
    jobDir: (job: { url: string }) => jobDirOf(job.url),
    tz: localZone(),
    wait: (ms: number) => setTimeout(ms),
  };
  runEvery('poster', POST_EVERY_MS, async () => {
    await postingTick(poster);
    await summaryTick(poster);
  });
  // Temporary: marketing Shorts to Google Drive. Its own loop, so a poster failure never holds it up.
  runEvery('drive', POST_EVERY_MS, () => deliveryTick(poster));
  // Not checked yet since the daemon started: the first look checks at once (catching up after the
  // PC was off). Only checks that ran count, so turning autonomous mode on checks soon.
  let lastCheck = Number.NEGATIVE_INFINITY;
  runEvery('discovery', DISCOVER_LOOK_MS, async () => {
    const { enabled, checkEveryHours } = readSettings(base.db).autonomy;
    // A focus game live: only live clips (it checks once the streams end).
    if (
      enabled &&
      !liveOnly(base.db) &&
      base.now().getTime() - lastCheck >= checkEveryHours * HOUR_MS
    ) {
      lastCheck = base.now().getTime();
      await discoveryTick({ ...base, wake, tz: poster.tz });
    }
  });
  runEvery('disk', DISK_EVERY_MS, () => diskTick(base, dataDir()));
  // 15c/15d: live focus streams are watched every minute.
  const ytDlpContext = {
    run: runProcess,
    ytDlp,
    log: (m: string) => process.stdout.write(stamped(m)),
  };
  runEvery('live', LIVE_EVERY_MS, () => liveTick({ ...base, wake, ytDlp: ytDlpContext }));
  // yt-dlp updates itself from GitHub at start and every day, so a YouTube change is usually fixed
  // before the night's downloads (a failed download also updates it).
  const log = (message: string) => process.stdout.write(stamped(message));
  runEvery('yt-dlp', DAY_MS, () => updateYtDlp({ run: runProcess, ytDlp, log }));
  // Analytics numbers change once a day; a few looks a day catch them soon after they land.
  runEvery('stats', STATS_EVERY_MS, async () => {
    // A failed pull (its error is logged) still lets the channels learn from what is known.
    try {
      await statsTick(base);
    } finally {
      await learn();
    }
  });
}
