# Phase 7: YouTube posting and autonomy

## 1. Goal
Snipster posts the Shorts its safety gate passes to the right YouTube channel, at set times, and
finds new streams from your sources by itself (product-plan §6 S12 Publish, §10 Autonomous mode,
§11 failure table, §14 Phase 7).

**Your choices (2026-10-03):**
- **Auto-post** what the gate passes, so you no longer approve each Short. You can still reject one
  before its slot, and held Shorts wait for you.
- **Two posts per channel per day** to start; it's a setting, and 3 is a click away.
- **Telegram comes later.** Alerts appear in the app and as Windows notifications.
- **Google setup isn't done yet:** follow `docs/guides/youtube-setup.md`.

**Facts checked 2026-10-03** (YouTube Data API revision history and the videos.insert reference):
- **Uploads have their own quota bucket:** 100 `videos.insert` calls a day per Cloud project. Other
  calls share 10,000 units a day, and reads cost 1 unit. The "~1,600 units, ~6 a day" in our spec
  checklist is out of date.
- **A project that hasn't passed the API audit can only upload private.** It's undocumented whether
  `publishAt` still publishes for such a project, so the first live upload tests it. Until the audit
  passes, Snipster may have to leave Shorts as "uploaded private, publish in Studio".

## 2. Three milestones, each built test-first and committed on its own
**7a: Channels and posting (the core)**
- **Connect a channel:**
  1. You pick a niche in the app.
  2. The daemon opens Google sign-in in your browser: OAuth with a loopback redirect to 127.0.0.1
     and PKCE, scopes `youtube.upload` and `youtube.readonly`.
  3. You pick the Brand Account channel.
  4. The daemon checks `channels.list?mine=true` and shows that channel's title for you to confirm.
     It's stored with its refresh token; one niche maps to one channel.
- **If Google answers `invalid_grant`,** that channel is paused and the app asks you to connect it
  again.
- **The plan (pure, `core/src/posting/plan.ts`):** each day's slots (local times, stored in UTC) are
  filled from the Shorts ready to post:
  - **Ready means:** the gate said post and you didn't reject it, or you approved it. Its source is
    still allowed. Its channel is connected.
  - **Order:** the freshest stream first, at most 2 in a row from one source, and no Short that
    overlaps an already posted Short from the same stream by more than 30% of its source range.
  - **A slot that passed unfilled** is spaced from now, never posted in a burst.
- **Uploading (`core/src/youtube/`, plain `fetch`, no SDK):**
  - A Short is uploaded about 24 h before its slot as private with `publishAt`, so YouTube publishes
    it even when the PC is off.
  - **Resumable upload:** a 5xx response is retried with backoff; a 308 response resumes from the
    returned range.
  - **The description:** the source credit (title and URL) first, then the designed description and
    hashtags, then a short `ref:` key.
  - **After a lost response,** Snipster reads the channel's latest uploads (1 unit) and looks for
    that key before uploading again.
  - **After upload, verify:**
    - poll `videos.list` until processing finishes, and record any rejection reason;
    - check that the upload is a Short: `/shorts/{id}` doesn't redirect to `/watch` (a heuristic,
      recorded and never blocking);
    - check that `publishAt` held. If the project is locked to private, the post is marked
      "publish in Studio" and you're alerted.
- **The quota ledger** counts uploads and units per Pacific day, so no call is made past the limit:
  - `quotaExceeded` waits until the reset;
  - `uploadLimitExceeded` waits 24 h.
- **The database (migration 3):**
  - `channels`: niche (unique), YouTube channel ID, title, refresh token, status;
  - `posts`: job, Short, channel, slot (UTC), state, video ID, `ref`, error, attempts;
  - `quota`: day, uploads, units.
- **Settings:** posts per day per channel (default 2), slot times (defaults 12:00 and 19:00; for 3,
  10:00, 15:00 and 20:00), and a "Pause posting" switch.
- **The app:**
  - a Channels screen (connect, reconnect, the connected channel's title);
  - a Posts screen (upcoming and recent, with cancel before upload and "Open in Studio");
  - Clips shows "scheduled for Tue 19:00 on <channel>";
  - Startup checks gain "YouTube channels connected".

**7b: Discovery and the nightly window**
- **Each allowed source is checked every 30 min:**
  - **YouTube:** the channel's RSS feed, then `videos.list` for duration and live state. A stream
    counts as finished once `liveStreamingDetails.actualEndTime` is set. Shorts, premieres and
    upcoming streams are skipped.
  - **Twitch:** Helix `/videos?type=archive` with an app token. While the channel is live (Helix
    `/streams`), its newest VOD is still recording, so it's skipped.
  - **Every source:** at least 30 min long; only videos published after the source was added (or
    in the last 3 days); dedupe by URL.
- **Sources store their resolved channel or user ID**, so a renamed handle can't break them.
- **New videos become jobs:**
  - auto-found jobs run only in the nightly window (default 00:00–08:00);
  - a job you start with Clip it runs right away;
  - while a job runs, a small PowerShell child holds Windows' "stay awake" flag
    (`SetThreadExecutionState`), so the PC doesn't sleep mid-job.
- **Settings:** the nightly window, and autonomous mode on or off (the Home toggle).

**7c: Tray, alerts and the daily summary**
- **Closing the window keeps the app in the tray.** The tray shows a status line, with "Pause
  posting", "Open" and "Quit".
- **Alerts** (an `alerts` table, with the same alert at most once an hour):
  - a channel needs reconnecting;
  - quota or upload limits;
  - "publish in Studio";
  - a job failed twice;
  - low disk space;
  - Claude logged out.
- **Where alerts show:** in an Alerts list in the app, and as Windows notifications while the app runs.
- **A daily summary** of what was posted, held and rejected.

## 3. Files (existing first; package boundaries kept)
- **Existing:**
  - shared: `api.ts`, `settings.ts`, `source.ts`, `job.ts`;
  - core: `db/open.ts` (migration 3), `db/decisions.ts`;
  - daemon: `api.ts`, `job-runtime.ts` (window, discovery timer), `runner.ts` (manual jobs first);
  - app: `main/index.ts` (tray, notifications, opening the browser), `preload`, screens (Clips,
    Settings, Home, Checks);
  - `checks.ts`; docs.
- **New:**
  - shared: `posting.ts`;
  - core: `youtube/{oauth,upload,videos,quota}.ts`, `posting/plan.ts`,
    `discovery/{rss,youtube,twitch}.ts`, `db/{channels,posts,alerts}.ts`;
  - daemon: `api-channels.ts`, `api-posts.ts`, `poster.ts`, `discovery.ts`, `keep-awake.ts`;
  - app: `screens/{Channels,Posts,Alerts}.tsx`;
  - `docs/guides/youtube-setup.md`; ADR-0008 ("YouTube over plain fetch; tokens in the data folder").

## 4. Tests to write first
- **The plan:**
  - fills today's free slots in order;
  - never puts 3 from one source in a row;
  - skips a Short that overlaps a posted one by more than 30%;
  - skips Shorts from sources that aren't allowed, Shorts you rejected, and Shorts whose channel
    isn't connected;
  - spaces missed slots from now;
  - converts local slot times to UTC across a daylight-saving change.
- **Upload:**
  - the resumable start, the PUT, a 308 resume, and a 5xx retry;
  - the private status and `publishAt` are always set;
  - the description begins with the credit and ends with the `ref`;
  - a lost response finds the existing upload by its `ref` instead of uploading twice.
- **OAuth:** the PKCE pair and the auth URL; the code exchange; `invalid_grant` pauses the channel;
  a channel mismatch is reported.
- **Quota:** the day resets at midnight Pacific; `quotaExceeded` and `uploadLimitExceeded` are
  deferred.
- **Verify:** a processed video; a rejected one; the private lock leading to "publish in Studio".
- **Discovery:**
  - RSS parsing;
  - a finished, upcoming or still-live stream;
  - a Twitch archive while the channel is live;
  - too short, too old, a duplicate, or a source that isn't allowed.
- **The nightly window:** an auto job waits until the window opens; a manual job runs at once.
- **API routes:** every new route requires the token; the Posts and Channels screens round-trip.
- **Fixtures:**
  - `fixtures/youtube/*.json` is written from the documented response shapes for now and replaced
    by recorded ones after the first live call;
  - Twitch and RSS samples too;
  - no network in tests.
- **Manual check:**
  1. Connect both channels.
  2. Upload one Short private with `publishAt` 1 h ahead, and check it publishes.
  3. Run one full auto night.

## 5. Out of scope
- Telegram (later; you chose this).
- Start at login and the disk policy (Phase 9).
- Analytics and tuning the slots (Phase 8).
- Deleting a video that's already uploaded (cancel only works before upload).
- Posting a Short to more than one channel.
- TikTok and Instagram.

## 6. New dependencies
None:
- Google, Twitch and RSS use `fetch`, `node:crypto` and `node:http`; RSS is parsed with a small
  extractor.
- The tray and notifications are built into Electron.
- Keep-awake goes through PowerShell, using the process wrapper.

## Your setup (in parallel, a few days of Google lead time)
`docs/guides/youtube-setup.md`:
1. Create the two Brand Account channels.
2. Create the Cloud project and enable YouTube Data API v3.
3. Set up the OAuth consent screen **In production**, and create a Desktop OAuth client.
4. Apply for the API audit now.
5. For 7b: register a Twitch developer app.
