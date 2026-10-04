# Phase 10: hardening

## Goal
Snipster should run for weeks unattended. A failure either fixes itself or raises one clear alert; it never quietly loses a night (product-plan §11, the failure table). This phase covers the gaps found in Phases 7–9's real nights.

## Smallest design that works
1. **Eval and app jobs can share a folder.** One VOD in both writes to the same job folder.
   - Today full mode (eval) would read a link job's `video/index.json`, and fetch-video overwrites the root `probe.json`.
   - **The fix:** each video reader gets the mode, and sections mode keeps its frame info in `video/probe.json`. Full mode ignores `video/`; sections mode never writes root files that full mode owns.
   - Full mode's cache keys don't change, so the eval's saved work stays valid.
2. **YouTube feed fallback.**
   - **The problem:** RSS feeds answered 500/404 for several Hololive channels overnight.
   - **The fix:** when the feed fails, read the channel's uploads playlist instead (`playlistItems`, 1 unit), then `videos.list` as now.
   - **One alert per check** listing the sources it couldn't read, not one per source.
3. **An expired Claude login waits instead of failing.**
   - `claude-cli.ts` tells login errors ("not logged in", "OAuth token", 401) apart from others, as a typed `AuthError`.
   - The runner treats it like the usage limit: the job waits and retries every 30 min, with one alert ("Run `claude` and log in").
4. **yt-dlp stays current.** It's the official GitHub build (`win_exe`, stable), which updates itself from GitHub with `yt-dlp -U`.
   - **Every day before the night window,** the daemon runs `yt-dlp -U`, so a YouTube change is usually fixed before it fails a job.
   - **After a download fails for a reason other than the bot check,** every yt-dlp caller (the full download, fetch-audio, fetch-video, frame grabs) updates and retries once. If that still fails, it retries on the nightly build (`--update-to nightly`), which gets YouTube fixes days earlier. All of this goes through one shared helper with `withBotRetry`.
   - **The update time** is noted in the daemon log.
5. **Retry a found stream now.** Retry on a failed automatic job makes it a manual one, so it runs at once instead of waiting for the night window (TheBurntPeanut, 2026-10-04).
6. **Disk: no 48 kHz copy of the whole stream.**
   - `audio_48k.wav` is 3.2 GB of a 5.5 GB job.
   - Render and signals read the source audio instead (`source-audio.m4a`, or `source.mp4` in full mode), with the denoise filter applied as they read.
   - The audio step keeps only `audio.wav`, at 16 kHz for analysis.
   - **The cost:** signals re-runs once, and so do the Claude steps after it on the next eval.
7. **Tests for the failure table.** Every row of §11 gets a named test, or a pointer to the existing one in PROGRESS. The gaps above get new ones.

## Files to touch
- **Existing:**
  - `daemon/src/{login-item,discovery,runner,job-runtime}.ts`
  - `core/src/discovery/youtube.ts`
  - `core/src/llm/claude-cli.ts`
  - `core/src/errors.ts`
  - `core/src/steps/{fetch,fetch-video,audio,signals,shorts}.ts`
  - `core/src/frame.ts`
  - `core/src/render/{audio,graph}.ts`
  - `core/src/media/video-index.ts`
  - `core/src/db/jobs.ts`
  - `daemon/src/api-jobs.ts` (retry)
  - docs
- **New:**
  - `fixtures/youtube/playlist-uploads.json`
  - `fixtures/llm/stream/auth-expired.jsonl`

## Tests to write (first, run red)
- **Shared folder:**
  - a sections job leaves the full-mode readers' inputs alone;
  - full mode ignores `video/`;
  - the fingerprints of a full-mode job are unchanged.
- **Discovery:**
  - a feed 500 or 404 falls back to the uploads playlist;
  - one alert names every unreadable source.
- **Claude login:**
  - the recorded auth-failure stream becomes `AuthError`;
  - the runner waits and retries with one alert, and doesn't fail the job.
- **yt-dlp:**
  - the daily update runs once a day, before the window;
  - a failed section download updates and retries once, then tries the nightly build;
  - a bot-check failure keeps its own retry.
- **Retry:** a failed automatic job retried from the app becomes manual and is picked at once outside the window.
- **Audio:**
  - render and loudness read `source-audio.m4a` and denoise when `audio.json` says so;
  - signals read the source audio;
  - no `audio_48k.wav` is written.
- **Manual:** one real night with the fallback and the smaller disk use.

## Out of scope
- **The daemon dying with `pnpm dev`.** Only the dev setup has a terminal's process tree. The installed app (Phase 12) and the login entry start the daemon on its own. If it ever happens in dev, restart the daemon from the login entry's command.
- **Closing to the tray:** already built in Phase 7. Closing the window hides it to the tray; only the tray's Quit ends the app.
- The step-time estimates for local files (link jobs are what the app runs).
- Speaker-detection GPU fallbacks (never seen failing).
- Face and cut cues for moment finding (Phase 9's future list).
- Other operating systems.

## New dependencies
None.

## As built (2026-10-04)
- **Item 1 is separate eval folders** (`jobs/eval/<id>`) instead of a mode passed to every video reader: eval and app jobs never share a folder. The 3 eval-only folders were moved and stay cached.
- **Item 6 covers links only.** Full mode (local files, the eval) keeps its 48 kHz wav, so its cache keys and timing don't change.
