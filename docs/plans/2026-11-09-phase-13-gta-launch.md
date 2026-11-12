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

### [x] 13e. Game-first framing for action Shorts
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

### [x] 13f. Installer and launch-day checklist
- Bump the app version to 1.6.0, run `pnpm check`, `pnpm build:win`, then install over 1.5.0 (data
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

<!-- Added 2026-11-12: ideas ported from openshorts (MIT). Comparison and reasons:
     docs/plans/2026-11-12-openshorts-port.md. Installer 1.7.0 replaces 1.6.0 for launch. -->
**Cut line:** if 13i isn't green by **Nov 16**, ship 1.7.0 with 13g, 13h and 13k only.
Source for exact constants: https://github.com/mutonby/openshorts. Port from these files:
- `reframe_v2.py` (`SmoothedCameraman`)
- `screencast_layout.py` (`wide_action_centre`)
- `punch_in.py`
- `subtitles.py` (pop effect)
- `twitch_signals.py` (`promote_hot_windows`)

### [x] 13g. 60 fps and up to 1440p sources (small)
- **One fps rule in `packages/shared`:** `outputFps(sourceFps) = sourceFps >= 50 ? 60 : 30`. It replaces the four `FPS = 30` constants:
  - `core/edl/tighten.ts` (snap grid), `core/edl/compile.ts`, `core/render/graph.ts` (`fps=`, `-r`);
  - `core/steps/fetch.ts` `OUTPUT_FPS` (the VFR re-encode keeps 60 when the source is 60).
- **Passing fps through:** tighten and compile get the probe's fps inside their existing input objects (≤4 params rule).
- **Formats:** `height<=1080` → `height<=1440` in `fetch-video.ts` `SECTION_FORMAT` and in full mode in `fetch.ts`. A 1440p game crop is then ~1160 px wide, so no upscaling. Twitch mostly tops out at 1080p60; YouTube VODs get the gain.
- Render version 21.
- **Tests to update:** `graph.test.ts` ("encodes 30 fps"), `fetch.test.ts` (forces 30), `tighten.test.ts` (30 fps grid). Add 60 fps cases.

### [x] 13h. Twitch-clip slots in merge (small)
- **Merge input:** `moments/merge.ts` `mergeCandidates` also gets the clips. The step adds `clips.json` to its manifest inputs.
- **Saved slots:** keep `CLIPPED_SLOTS = 5` of `KEEP = 16` (a third, like openshorts) for clusters that overlap the most-viewed clips. Only clips at or above the median views count. Reuse that median rule from `moments/tagged-transcript.ts` (move it to a shared helper if it's used twice). The rest of the slots are filled by score as now.
- The tournament still decides. This only stops clipped moments from being dropped before ranking.
- **Test:** `merge.test.ts`: a low-score candidate that overlaps a hot clip survives KEEP.

### [x] 13i. Crop follows the action (the big one)
- **New `core/framing/motion.ts`** (pure):
  - Input: grey frames (320 px wide, 10 fps), the cam box to mask, and the crop width.
  - Per column: the sum of |frame diff| above 16 grey levels, so a still HUD or minimap doesn't count.
  - Prefix sums give the crop-wide window with the most motion. Move off the base x (the director's action x, else centre) only if that gains ≥10% motion.
  - `ponytail:` it can't tell a camera pan (whole frame moves) from action; the 10% gain rule keeps the crop still then.
- **New `core/framing/tripod.ts`** (pure). Motion centres become pan keyframes:
  - deadzone 0.25 × crop width;
  - pan speed capped at a slow speed, or a fast one when the target is more than half a crop away (tune constants);
  - a jump must repeat in 3 samples before the crop follows;
  - snap to the target at shot cuts (`shots.json`).
- **New step, run at render time** like camfind (`steps/camfind.ts` is the model):
  - ffmpeg via `proc.ts` decodes each Short's spans to a raw grey file in the job dir (`proc.ts` stdout is utf8 only, so a file, not a pipe);
  - output cached as `shorts/NN.motion.json`.
- **Schema:** a piece's content crop gets an optional `pan: {clipT, x}[]` (Zod, `shared/edl.ts` RenderEdl).
- **`render/graph.ts`:**
  - a pure `panExpr(keys)` builds a piecewise-linear crop `x` expression (crop x/y are evaluated per frame) in piece-local time, after `setpts=PTS-STARTPTS`;
  - `zoomed()` is applied to the moving box.
- **Scope:** content panels of the `stream` layout, game-first included. `single`, `split` and the cam panel don't pan.
- An ADR via /adr: "Claude names the region, code tracks motion inside it".
- **Tests:**
  - `motion.test.ts` with synthetic frames: a moving block is followed, a still HUD is ignored, a uniform pan stays centred;
  - `tripod.test.ts`: deadzone, speed cap, jump confirm, shot reset;
  - a `graph.test.ts` case for the pan expression.

### [x] 13j. Animated punch-in on game beats (action Shorts only)
- **Beats:**
  - first the game-sound events in the Short (explosion, crash);
  - else ebur128 peaks above `baseline + 0.6 × (peak − baseline)` (from `analysis/signals.ts` data);
  - beats at least 18 s apart.
- **Zoom curve:** 1.12×, with 0.25 s rise, 1.3 s hold and 0.55 s fall.
- **Render:** crop's w/h are fixed when the filter starts, so the zoom is `scale=w='…':h='…':eval=frame` followed by a fixed centre crop to the panel size. Content panel only.
- On action Shorts this replaces the static 1.0/1.1 swap in `compile.ts`.
- Needs `action: boolean` on RenderEdl, set from `steps/shorts.ts:207` `gameFirst`.
- Add a note to ADR-0004's amendment: code places these zooms, not Claude.
- **Tests:** a pure beat picker and the zoom expression.

### [x] 13k. Caption pop on action Shorts
- In `render/captions.ts`, when `edl.action` is true:
  - caption text is uppercase;
  - the spoken word gets `\fscx90\fscy90\t(0,110,\fscx108\fscy108)` together with the yellow.
- The font stays Montserrat ExtraBold. Anton (OFL) can be added later if the look needs it.
- Talking Shorts keep the clean style. Update the file's header comment.
- Depends on `edl.action` from 13j. If 13j is cut, add that field here instead.
- **Test:** `captions.test.ts` for both styles.

### [x] 13l. Installer 1.7.0
- Bump the version and build. Keep `Snipster Setup 1.6.0.exe` as the fallback.
- Install 1.7.0 instead of 1.6.0 (13f's install step, Nov 17–18). The Nov 19 checklist adds:
  - check pans and zooms on the first GTA action Shorts in Review;
  - check the output is 60 fps.

<!-- 13m was added on 2026-11-12 as an optional test after launch. No research shows flashes or B&W
help retention; moderate visual change does (docs/plans/2026-11-12-expansion-research.md). -->
### [x] 13m. Optional effects A/B test (skipped 2026-11-12 by the user)
- One effect only: a 0.4 s B&W freeze on the payoff word of action Shorts.
- A pure picker in `core/edl`: a stable hash of jobId+nn puts half of the action Shorts in the effect
  arm. The arm is saved on the post.
- **Render:** `hue=s=0` plus a frame hold on that piece in `render/graph.ts`. Content panel only.
- **Learner/stats:** average view % per arm. Decide after 20 or more Shorts per arm, and remove the
  effect if it loses.
- ADR-0004 note: code places the effect, not Claude.
- **Tests:** the arm picker (stable, about 50/50) and a `graph.test.ts` case for the freeze.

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
- 13f: the installed 1.6.0 starts, the daemon runs, and Settings shows the focus game.
- 13g–13k: re-render one cached action job and one talking job (`pnpm snip inspect <job>`):
  - ffprobe shows `r_frame_rate=60/1` on a 60 fps source;
  - in Review, the action Short pans with an explosion and doesn't jitter on a still scene;
  - the action Short zooms on the crash and its captions pop;
  - the talking Short is unchanged apart from the fps.
- 13h: `pnpm eval` on `caseoh-stream`, no drop in Top-5 agreement.
- 13l: the installed 1.7.0 starts and renders a 60 fps Short.
- 13m: half of the new action Shorts show the freeze in Review, and stats show view % per arm.
