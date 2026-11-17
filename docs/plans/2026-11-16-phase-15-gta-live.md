# Phase 15: GTA-only channel, chat spikes, live clipping

## Context
The streamers channel moves to GTA 6 only after the game launches on 2026-11-19. Today moments come from the
transcript, the audio events (AST: explosion, crash, siren, screaming…), loudness and viewer clips
(Twitch/Kick). Nothing reads chat, and nothing runs until the VOD ends: the daemon looks at sources every
6 h, jobs run only from 00:00 to 08:00, and Shorts wait for one of 3 fixed slots, so a moment is posted
a day or more after it happened. On launch week the first upload of a moment wins.

**User decisions (2026-11-16):**
- The order: GTA-only and chat spikes on VODs before launch, then live clipping.
- Spoilers and in-game gore are allowed. Nothing about the game is blocked. (Checked: no prompt or code
  blocks them today. The judge's `context` failure could still hold a Short that depends on the story.)
- A live Short posts as soon as the judge clears it, outside the slots, up to a daily cap.
- Live jobs run only while the PC is idle. VOD jobs keep the night window.

Starts Phase 15 (14b and 14c stay deferred).

## Features (built in order; each ends with `pnpm check` green)

### [x] 15a. GTA only, and game content is never a failure (small, before Nov 18)
- `shared/settings.ts` `FocusGameSchema`: add `only: boolean` (default false). Settings › Automation ›
  Focus game: a "Only this game" switch.
- `daemon/discovery.ts` (where `isFocus` marks videos, around line 64): when `only` is set, drop the
  videos that aren't focus videos before `orderFound`. Test that sits beside the existing focus test.
- Prompts (`llm-prompt` skill): one line in `judge-system.md` (the normal-look paragraph, line 5) and in
  `review-system.md` (lines 20–23): "In-game violence, gore and story spoilers are normal content,
  never a failure."
- Installer 1.7.2. Commit the version bump with the build this time (git was showing 1.7.0 while 1.7.1
  was installed).

### [x] 15b. Chat spikes as a moment signal on VODs (before Nov 18 if the probes pass)
**Probe first (half a day, a scratch script, no product code):**
- Twitch: GQL `VideoCommentsByOffsetOrCursor` in offset mode on a real GTA VOD. Check: the current hash,
  no integrity error, and how long a full VOD takes. Unofficial and fragile (TwitchDownloader says Twitch
  is cracking down), so a failure must leave `chat.json` empty and the job still runs.
- YouTube: `yt-dlp --skip-download --write-subs --sub-langs live_chat` on a past stream. Check for
  `videoOffsetTimeMsec`.
- Kick: look for a chat-history endpoint in the VOD player's network requests. Plain `fetch` worked on
  Kick's API in 14a. Build only the readers whose probe passes.

**Build:**
- `shared/analysis.ts`: `ChatSchema` = `{ rate: number[] }`, messages per VOD second. Constants
  `CHAT_SPIKE = 3` (times the local baseline), `CHAT_BASE_S = 600` (rolling median window),
  `CHAT_LAG_S = 15` (chat reacts after the moment: stream delay plus typing).
- Readers, each validated with Zod, injected like `clipsOfVod`:
  - `core/discovery/twitch-chat.ts` (the GQL pager);
  - `core/discovery/youtube-chat.ts` (runs `runYtDlp`, parses the JSON lines);
  - Kick, if its probe passes, next to `kickVodClips` in `core/discovery/kick.ts`.
- `core/steps/chat.ts`: a copy of `steps/clips.ts`, with output `chat.json` (empty when there is no
  reader). It is wired in `pipeline.ts` next to `clipsStep` and gets `PipelineOptions.chatOfVod`, which
  the daemon builds in `daemon/job-runtime.ts:52-60` the same way it builds clips.
- `core/moments/chat-spikes.ts` (pure): sum the counts over 10 s windows, compare each one to the rolling
  median (`analysis/mean.ts` `median`), keep windows at or above `CHAT_SPIKE` × baseline with at least
  1 msg/s, and merge neighbours. Returns `{ atS, ratio }[]`. `ponytail:` raw message rate; count laugh
  emotes (KEKW, LUL) if spikes miss funny moments.
- The tagger (`moments/tagged-transcript.ts`): add `chat` to `TagInputs` and tag the sentence that ends
  up to `CHAT_LAG_S` before a spike `[CHAT ×4]`. `TAGGER_VERSION` 4. Add `chat.json` to `TAG_INPUT_FILES`
  (`steps/discover.ts:36`).
- Prompt (`llm-prompt` skill): the `discover-system.md` legend gets `[CHAT ×n]` ("chat ran n times
  faster than usual just after this"). The game-stream rule changes to "check every [CLIPPED] and
  [CHAT] stretch".
- Merge (`moments/merge.ts` `keep`): moments that overlap a chat spike fill the `CLIPPED_SLOTS` left
  after the clipped ones, strongest ratio first. `mergeStep` version 3, with `chat.json` as an input.
- Tests (`write-tests` skill): spike finding from a fixture array, tag placement with the lag, the merge
  slots, and each reader against a recorded fixture in `fixtures/twitch/`, `fixtures/youtube/`.

### [x] 15e. A quality bar instead of 6 Shorts per VOD (user request 2026-11-17, before launch)
Plan: docs/plans/2026-11-17-quality-bar.md. Built ahead of 15c and 15d, which come after launch.

### [ ] 15c. Live watcher, detection only (after launch, a dry run on real streams)
- `daemon/live.ts`: every 2 min, find allowed Twitch and Kick sources that are live in the focus game
  (Helix `streams` has `game_id`; Kick's channel API has the livestream category).
- Live chat with no login, using Node 24's built-in `WebSocket` (no dependency): Twitch anonymous IRC
  (`wss://irc-ws.chat.twitch.tv`, nick `justinfanNNNN`), Kick Pusher (`chatrooms.{id}.v2`). Messages are
  counted per second in memory. The same `chatSpikes` runs on the rolling counts.
- The second signal: Helix clips made in the last few minutes of the broadcast (a burst of clips is a
  moment). Their `vod_offset` is null while live, so they are placed by `created_at`.
- Moments are only logged (a `live_moments` table: source, wall time, ratio, clip count) and shown in
  Alerts. A few hours of launch streams set the thresholds before anything is cut.

### [ ] 15d. Cut, render and post live moments (after 15c)
- **Probe first:** can yt-dlp `--download-sections` cut a slice from a still-growing Twitch archive VOD a
  few minutes after it happened? Same for Kick's live VOD entry. If not, the fallback is a rolling
  recording of the live HLS (ffmpeg segments, last 15 min kept).
- On a moment: wait 60 s, cut from 90 s before to 45 s after into a local file, and queue a job with
  `origin: 'live'`. Local-file jobs already run (`pipeline.ts:70`, full mode).
- The runner (`daemon/job-runtime.ts` `allowAuto`): live jobs skip the night window but start only once
  the PC has had no input for `live.idleMinutes` (default 5). That's read by `daemon/idle.ts`, a
  PowerShell `GetLastInputInfo` call: no dependency.
- Posting (`core/posting/plan.ts`): a cleared live Short is uploaded public at once, outside the slots,
  up to `posting.livePerDay` (default 3).
- No double posts: the posted live spans are saved per source and stream. When the VOD job runs at
  night, merge drops candidates that overlap them (wall time minus the VOD start).

## Verification
- `pnpm check` green after each feature, then the `simplifier` subagent.
- 15a: unit test for the only-focus filter. The installed 1.7.2 shows only GTA VODs in Queue.
- 15b: `pnpm snip inspect` on one real GTA Twitch VOD: `chat.json` is filled, `[CHAT ×n]` tags show up
  in the discover log, and a spike lines up with a scream or crash when you watch the render. `pnpm eval`
  on the gaming entries shows no drop.
- 15c: a live GTA stream logs moments within ~1 min of chat spiking. Check them against the Twitch clips
  made at the same time.
- 15d: one live moment is posted within ~15 min of happening (an idle PC). The night VOD job doesn't post
  the same span again.

## Not in this phase
- Instagram (14b, 14c). Vision moment detection (frame motion or Claude frames), until chat and clips are
  shown to miss moments. YouTube live chat in real time. Compilations made from several VODs.
