# Phase 13: GTA 6 launch: gaming moments and framing

## Context
GTA 6 launches **2026-11-19** (pre-load Nov 10). Every streamer source will play it for weeks, and the
streamers channel needs a boost (similar views to VTubers, but 71 vs 223 subscribers). Today:
- Discovery takes streams in creator order, whatever game they are playing.
- Moments are found from the transcript and audio only. Game moments are mostly visual (crashes, chases,
  glitches), and chat's own Twitch clips are not used.
- The cut starts 0.05 s before the first spoken word (`edl/tighten.ts` `PAD_S`), and silences are
  jump-cut to 0.3 s. **A silent crash just before the scream can never be in the Short.**
- An event in a gap under 3 s, or more than 1.5 s after a sentence, shows up nowhere in the transcript
  (`moments/tagged-transcript.ts`).
- The stream layout always gives the game a 1080×1152 panel cut from the middle of the frame. The
  director's `action` pick only runs when no cam is found.

**Outcome:** a new installer in use from Nov 19 that clips GTA 6 VODs first, finds the moments chat
already clipped, hears game sounds, keeps the cause before the reaction, and frames action Shorts
around the game.

**User decisions (2026-11-09):**
- GTA VODs **always** go before non-GTA VODs (the one-per-creator rotation still applies within each group).
- New streamers come from a launch-day lookup command and are added by hand. Allowed stays the user's call.

## Features (built in order; each ends with `pnpm check` green and its own commit)

### [x] 13a. Twitch clips as a moment signal
- **Core, `discovery/twitch.ts`:** add `vodClips(http, auth, vodId)`.
  - `videos?id=<vodId>` gives `user_id`, `created_at` and `duration`.
  - `clips?broadcaster_id=&started_at=&ended_at=&first=100`, following `pagination.cursor`.
    `ponytail:` cap of 5 pages (500 top clips; clips come back by views).
  - Keep only clips whose `video_id` is this VOD and whose `vod_offset` isn't null.
  - Returns `{ offsetS, durationS, views, gameId }[]`.
  - New `ClipsSchema` in `shared/src/analysis.ts`. Add `id` to `VideoSchema` (finishedVods needs it in 13b).
  - Reuses the module's `helix`/`DataSchema`, `TwitchError` and `fakeHttp`/`jsonFixture` in tests.
  - A new `fixtures/twitch/clips.json` (two pages, one null `vod_offset`, one clip from another VOD).
  - Before writing the schema, check the field names against the current Helix docs (researcher
    subagent). Named so far: `video_id`, `vod_offset`, `view_count`, `game_id`, `duration`.
- **Pipeline step `clips`** (`core/src/steps/clips.ts`):
  - params `{ url }`, output `clips.json`.
  - Steps have no `Http` or credentials, so the network call is injected like `MetadataDeps`
    (`steps/metadata.ts`): `pipelineSteps` opts get `twitchClips?: (vodId) => Promise<Clip[]>`. The daemon
    builds it in `job-runtime.ts` from `readTwitch` (`daemon/src/discovery.ts` `logins()`).
  - It writes `[]` when the URL isn't `twitch.tv/videos/<id>` (YouTube, a pasted file) or no Twitch app
    is saved, so downstream inputs always exist.
  - It runs right after `audioEventsStep`. VOD offset equals audio time: the audio is the whole VOD from
    0 (`aresample first_pts=0`), confirmed in exploration.
- **Tagger:**
  - Add `clips` to `TagInputs`, `loadTagInputs` and `TAG_INPUT_FILES` (`steps/discover.ts:35`).
  - Each sentence overlapping a clip window gets `[CLIPPED ×n, 52k views]` (clips and views summed per
    sentence). Only clips at or above the VOD's median views count, so one-view clips don't tag everything.
  - Bump `TAGGER_VERSION` to 3. This re-runs discover, rank, design and review on jobs that run again.
- **Prompts:** add `[CLIPPED …]` to the legend in `discover-system.md:4-6` and `design-system.md:5`
  ("viewers clipped this live; strong evidence of a moment, though the clip window starts up to ~30 s
  before it"). Use the `/llm-prompt` skill.

### [x] 13b. GTA first in discovery, plus the launch-day lookup
- **Setting "Focus game"** (shared settings schema; Settings › Automation, with the current save-keeps-
  other-values pattern):
  - `{ twitchName: string, titleWords: string[] }`, empty means off.
  - The Twitch game id is resolved once per discovery tick with `games?name=`.
- **Focus test** (pure, `core/src/discovery/focus.ts`): a found video is focus when
  - its title has one of `titleWords` (case-insensitive; the only test for YouTube sources), or
  - at least 30% of its clips (Twitch, via `vodClips`) have the focus game id.
    `ponytail:` share threshold set by hand; tune after launch week.
- **Ordering, `orderFound` (`discovery/order.ts`):**
  - `FoundVideo` gets `focus: boolean`, and the sort key puts `focus` first (`b.focus - a.focus`) before
    the existing `rank → tier → value → publishedAt`.
  - Tests in `order.test.ts`: a focus VOD from a weak creator beats a non-focus VOD from Kai; two focus
    VODs still alternate creators.
- **Daemon discovery** (`daemon/src/discovery.ts`) calls `vodClips` only for found Twitch VODs and only
  when a focus game is set. That's about 1–5 Helix calls per VOD, far below the 800/min limit.
- **Lookup command `pnpm snip focus-streams`** (`daemon/src/cli.ts`):
  - `streams?game_id=<focus>&language=en&first=50`, with existing sources dropped by Twitch login.
  - Prints login, viewers, followers (`twitchFollowers`) and channel URL, for the user to add in Sources.
  - It runs from the repo; the CLI stays dev-only, as in Phase 12.

### [x] 13c. Game sounds, and keeping the cause before the reaction
- **Worker (`audio_events.py` GROUPS):**
  - `siren`: Siren, Police car (siren), Emergency vehicle.
  - `crash`: "Smash, crash", Skidding, Tire squeal, Shatter, Glass.
  - Names must match AST `label2id` exactly (a KeyError otherwise), so check them in the worker env first.
  - Bump `audioEventsStep` version to 3 (`steps/analysis.ts:123`). The shared schemas are plain strings,
    so they need no change.
  - Add the first pytest for `audio_events`: every GROUPS name exists in the model's labels (config only,
    no inference).
- **Tagger, forward events:** `explosion`, `crash` and `siren` attach to the **next** sentence when they
  end up to 3 s before it (`[CRASH 1.2s just before]`). The cause comes before the reaction; laughter and
  other reaction sounds keep attaching to the sentence they follow. Covered by the 13a bump; tests in
  `tagged-transcript.test.ts`.
- **Compile, pre-roll for game events** (`edl/tighten.ts`, `edl/compile.ts`; pure, code-only, so
  ADR-0004 holds):
  - If a game event (explosion, crash, siren) ends within 3 s before a segment's first word, the cut
    starts at the event's start, up to `MAX_LEAD_S = 3`.
  - A gap inside a range that holds a game event is kept up to the event's end, not jump-cut.
  - The render step adds `audio_events.json` to its `inputs` (`steps/shorts.ts:253-262`).
  - Tests: a crash at −2 s gives a 2 s lead; laughter at −2 s gives none; an event at −5 s gives none.
- **Product-plan:** update the label list in `docs/product-plan.md:298`.

### [x] 13d. Gaming guidance in the discovery prompt
- The niche profile can't carry this: an active learned style overrides `styles/streamers.profile.json`
  (`daemon/src/style.ts` `styleFor`), and learning caps moment types at 8.
- Add a short "Game streams" block to `discover-system.md` (all lenses, both niches, since VTubers play
  games too):
  - Good moments: escalating chaos, fails, cop and NPC interactions, glitches and physics, rage, a first
    look at something big.
  - The cause comes before the reaction, so the range starts on the sentence before the scream or the
    `[… just before]` tag.
  - `[CLIPPED]` stretches deserve a look.
- Follow `/llm-prompt`: re-record `fixtures/llm` if needed, then `pnpm eval` on the gaming eval entries
  (`caseoh-stream`, `xqc-gta-react`, `kaicenat-short-stream`) and note the result in PROGRESS.

### [ ] 13e. Game-first framing for action Shorts
- A taller game panel **zooms in and shows less of the game's width**, so game-first only ships together
  with the crop following the action.
- **Predicate** (pure, `core/src/edl/action.ts`): a Short is action when game events plus speechless
  stretches over 1 s cover at least 25% of its span. `ponytail:` hand-set threshold; tune on the first
  GTA Shorts.
- **Layout:**
  - Still `layout: 'stream'` with a `gameFirst` flag passed to `streamFraming` (`edl/reframe.ts:139`).
    The game panel is 1080×1344 (aspect 0.80); the cam strip is 1080×576 (aspect 1.875, which fits a
    16:9 webcam).
  - `render/graph.ts:51` reads the top panel's height from `crops[0]` instead of the 1152 literal.
  - `captionY` comes from the panel seam (it is already per piece).
  - `steady.ts` needs no change, because the layout value stays `stream`.
- **Following the action:**
  - For action Shorts, `directedScenes` (`steps/shorts.ts:164-180`) also asks the director on the first
    pass, with new prompt text ("this is an action Short: name where the action is").
  - When the scan found the cam, only the director's `action` x is used and the scan's cam stays
    (`frameFor`, `reframe.ts:221-260`). The director's cam answer still applies only to no-cam and
    flagged Shorts.
  - Cost: one Claude image call per action Short, cached in `shorts/NN.framing.json`.
- **Tests:**
  - `reframe.test.ts`: game-first crop sizes, and the action x moving the content crop with the scan's cam.
  - `director.test.ts`: asked for an action Short even with a cam box.
  - `shorts.test.ts`: a real ffmpeg render of a game-first piece.

### [ ] 13f. Installer and launch-day checklist
- Bump the app version to 1.1.0, run `pnpm check`, `pnpm build:win`, then install over 1.0.0 (data
  stays in `%LOCALAPPDATA%\Snipster`). Aim for Nov 17–18.
- **On Nov 19:**
  1. Settings › Automation › Focus game: `Grand Theft Auto VI` (check the name with `games?name=`) and
     title words `gta 6, gta vi, gta6, grand theft auto vi`.
  2. Raise the nightly limit to 2 per channel. Launch streams run 10 h+ (about 2.5 h of processing
     each), so watch the queue before going to 3.
  3. Run `pnpm snip focus-streams` that evening and add the top streamers you want.
  4. Run `pnpm snip inspect` on the first GTA job of xQc, Kai and CaseOh to check the cam crop, the
     game-first framing, and the `[CLIPPED]` tags.
- After launch week: clear the focus game; tune the 30% and 25% thresholds from the Stats screen.

## Not in this phase
- Chat replay (it needs Twitch's unofficial GQL).
- YouTube clip signals.
- Showing the lookup inside the app.
- Separate thresholds per game.

## Verification
- `pnpm check` green after every feature, then the `simplifier` subagent.
- 13a and 13b: unit tests with `fakeHttp` fixtures. Then one real Twitch VOD through
  `pnpm snip inspect`: `clips.json` is filled, and the tags appear in the discover log.
- 13c: on a real GTA VOD, `audio_events.json` shows crash and siren events. A Short whose reaction
  follows a crash starts on the crash (watch the render).
- 13d: `pnpm eval` on the gaming entries, no drop against the last run.
- 13e: render one action Short and one talking Short from the same GTA job and compare in Review.
- 13f: the installed 1.1.0 starts, the daemon runs, and Settings shows the focus game.
