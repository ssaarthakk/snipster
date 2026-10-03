# 0008. YouTube posting over plain fetch, one channel per niche, auto-posting what the gate passes

Date: 2026-10-03 · Status: accepted

## Context
Phase 7 posts Shorts to two YouTube channels (streamers, vtubers), both Brand Accounts under one
Google account, and finds new streams by itself. Facts checked on 2026-10-03:
- **Quota:** since 2026-06-01, uploads have their own bucket of 100 `videos.insert` calls a day per
  Cloud project; other calls share 10,000 units, and a read costs 1 unit.
- **Unaudited projects:** a project that hasn't passed the API audit can only upload private. It's
  undocumented whether `publishAt` still publishes for such a project.
- **Desktop sign-in:** OAuth uses a loopback redirect with PKCE. A consent screen in Testing gives
  refresh tokens that expire after 7 days; In production (unverified) they don't, and personal use
  needs no verification.

## Decision
- **No Google SDK.** OAuth, the resumable upload and the reads are about 300 lines over `fetch`, so
  googleapis' size and churn aren't worth it.
  - Every web API goes through one `Http` type: `fetch` in production, `fake-http.ts` with fixtures
    in tests. Tests never touch the network.
- **One channel per niche.**
  - Connecting runs the browser sign-in once per channel. The refresh token is bound to the Brand
    Account picked in Google's account chooser.
  - `channels.list?mine=true` names the channel in an alert, so a wrong pick shows at once.
  - The same channel can't serve two niches.
- **Secrets stay in the daemon's database:** the Google client, the Twitch app and the refresh
  tokens, under `%LOCALAPPDATA%\Snipster`.
  - They're never sent to the renderer, never logged, and only go to Google and Twitch.
  - The renderer never reads the Google client file: the main process reads it and the daemon
    validates it.
  - No OS keychain, because Electron's `safeStorage` lives in the app, not the daemon. This is a
    personal machine; revisit it if Snipster is ever shared.
- **Auto-post (your choice):**
  - A Short goes out if the gate said post and you didn't reject it, or if you approved a held one.
  - Slots are local times, one post per channel each (2 a day to start), for today and tomorrow.
  - **Order:** the freshest stream first, at most 2 from one source in a row when another source has
    one, and never more than 30% overlap with a posted Short from the same stream.
- **A day ahead, private with `publishAt`.** YouTube publishes even when the PC is off.
  - A post whose slot passed before its upload moves to the next free slot, never posted in a burst.
  - A post that stays private without a publish time becomes "publish in Studio", with an alert.
- **Idempotency:** each description ends with `ref: sn-xxxxxxxx`. Before retrying an upload,
  Snipster reads the channel's latest 25 uploads (1 unit) and adopts the one carrying that ref.
- **Failures:**
  - **Quota ledger:** counted per Pacific day; nothing is called past the limit.
  - **`quotaExceeded`:** stops uploads until the reset.
  - **`uploadLimitExceeded`:** pauses that channel for a day.
  - **`invalid_grant`:** marks the channel "reconnect" and pauses it.
  - **Any other error:** the post is retried, and fails with an alert after 3 tries.
- **Discovery** (only allowed sources):
  - **YouTube:** the RSS feed (free), then one `videos.list`. A stream counts once it's finished
    (`actualEndTime`) and at least 30 minutes long.
  - **Twitch:** Helix with an app token. The VOD of a stream that's still live waits.
  - **Lookback:** 3 days, so a new source never clips its back catalog.
  - **When it runs:** jobs found this way run only in the nightly window; jobs you start run at once.
  - **Staying awake:** a PowerShell child holds Windows' "stay awake" flag while a job runs.

## Consequences
- **Until Google's API audit passes,** Shorts may need publishing by hand in Studio. The first live
  upload shows whether that's so, and you apply for the audit at setup.
- **The fixtures were written from the documented response shapes.** Replace them with recorded
  responses after the first live calls.
- **Not built:** Telegram approvals (later), deleting an uploaded video from the app, posting one
  Short to two channels, and deduping a collab streamed on two channels.
