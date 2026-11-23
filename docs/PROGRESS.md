# Progress

## Current phase
Phase 17: Silent moments. Plan: docs/plans/2026-11-19-phase-17-silent-moments.md. Started 2026-11-19. Next: none. Phase 17 is done (17e built 2026-11-22); the next /feature starts Phase 18 (docs/plans/2026-11-22-phase-18-linux.md).

**Installer 1.8.2 (2026-11-21):** Phase 17a–17d; `packages/app/dist-installer/Snipster Setup 1.8.2.exe` built.

**Installer 1.8.3 (2026-11-21):** `packages/app/dist-installer/Snipster Setup 1.8.3.exe`. Fix: yt-dlp. (1) A Twitch VOD with a second init segment partway through its playlist ("Initialization fragment found after media fragments", yt-dlp#10878) is retried with `--downloader ffmpeg` and no update. Checked on twitch.tv/videos/2932350457: ffmpeg got past the switch at ~14x realtime. (2) The daily check runs `--update-to stable@latest`. Plain `stable` never left nightly, so yt-dlp had been on nightly since 2026-11-17. (3) "Requested resource not found" (a deleted Kick VOD) fails at once, without updates. (4) When the ffmpeg retry fails too, the download gives up instead of updating yt-dlp and moving it to nightly; a failed mobile-client retry still updates. The retry rules in `ytdlp.ts` are now one ordered table (`FAILURES`). The exe above predates (4) and was built while `build/icon.png` was missing (stock Electron icon): rebuild it with `pnpm build:win`.

**Installer 1.8.4 (2026-11-22):** `packages/app/dist-installer/Snipster Setup 1.8.4.exe`. Posting fixes: (1) `videoState` checks privacy before processing: three October posts were public on YouTube but stuck as "uploaded" because YouTube's processing flag never cleared. (2) Format rotation compares only with posts within 16 hours (`ROTATION_MS` in `posting/plan.ts`): before, the channel's last twist blocked every later empty slot, so "Schedule them" found "no free slot" for twists while Thu–Sat were empty.

**Installer 1.8.5 (2026-11-23):** `packages/app/dist-installer/Snipster Setup 1.8.5.exe`. Compilation pick fix: the pick step failed twice in a row ("the narration line has more than 10 words"). In job c07cf1761ea6, the repair try wrote lines of 11–12 words because "Number five," uses 2 of the 10 words. Now the error gives the count ("has 12 words; cut it to 10"), and `compile-system.md` says that "Number X" counts and shows a 10-word example. The output shape did not change, so no new fixture. Eval not run.

**Text look (2026-11-23, not committed).** The on-screen text now matches the two TikTok/Reels references you gave. All of it is still one ASS script (`render/captions.ts`).
- Fonts: TikTok Sans 12pt SemiBold is bundled (`assets/fonts/TikTokSans-SemiBold.ttf`, OFL, from the v4.000 release). It is used for the hook, the subtitles and the reaction box. Montserrat ExtraBold stays for the ranking title and list. `installFont` copies both.
- Hook: uppercase black text on a white box (`\an5`, so `hookY` is now the box centre), shown for the whole Short at each piece's `hookY`. A guess's question replaces it over the freeze.
- Subtitles: plain white phrase lines (up to 6 words / 32 characters) in natural case. The yellow spoken word and the action pop are gone.
- Positions (`edl/reframe.ts`): the split and stream hooks sit on the seam. Split captions go 230 px under the seam. Stream captions go 230 px above it, in the game panel, off the cam's face. Single-layout hook values moved from top edge to centre.
- Compilations:
  - The title is natural case, white with an outline, and one word is red. The word is `titleAccent`, a new compile output field: one word of the title or null, checked by the schema. Its default of null keeps `compile.streamers.json` valid, so no re-recording.
  - Ranking slots spread down the left side (520 + 190 per rank). Each has a big number in gold, silver or bronze for the top three, and its label in natural case in the same colour.
- Cache versions: render 27, pick 2, compose 2.
- Checked by burning the new ASS onto the clean copies of a stream Short (7d60d6e38ed3/01) and a ranking (c07cf1761ea6). Eval not run.
- Known gap: the hook box has square corners (ASS BorderStyle 3); the reference has slightly rounded ones.
- Same day, a third reference (an ohnePixel clip, "Tokyo radio at 5 AM"): no boxes.
  - Hook: Montserrat ExtraBold 100, yellow with a black outline and a hard shadow, in natural case. `hookWhite` is a new optional design field listing 1–2 words of each hook option to show in white. Old intents and `design.game-stream.json` still parse without it. The guess text became "What happens next?".
  - Subtitles: Montserrat ExtraBold 66, white with a hard black shadow, still phrase lines.
  - TikTok Sans is now used only by the compilation's reaction box.
  - Render version 28. The design prompt changed, so design re-runs on resumed jobs. Eval not run.
  - `shared/src/edl.ts` hit 300 lines, so the render EDL schemas moved to `shared/src/render-edl.ts`.

**For the user (morning)**
- Record `fixtures/llm/design.silent-moment.json`, then add its `llm/recorded.test.ts` case (17c). Why: it needs a real design answer for a silent GTA moment, and no transcript on disk has ticks yet (finished jobs keep their old transcript), so a job must re-run, which the overnight run may not do. How: re-run one GTA job (e.g. `2f9fcea90c97`) from the transcript step on so 17b's transcript is built, save its real design answer for a mostly silent moment as the fixture, then add a case next to `design.game-stream.json` that parses it with `EdlIntentSchema` and checks `designSchema` accepts it (hook options present).
- Check on real video (17c/17d): a live cut with no speech around its spike should end as a held Short with hook text. Why: it needs a real live job. How: after the re-run above (or the next live cut), open the Short and confirm it holds the action and shows hook text.
- Done 2026-11-21: `fixtures/llm/look.gta-silent.json` recorded from a real look (13 tiles, GTA 6 live cut run with `pnpm snip run`, job `fd497aa351cd`), with its `recorded.test.ts` case.
- Checked 2026-11-21 on that live cut (as a local file): 11 indexed no-speech lines (75 ticks) in the real gaps, tagged `[MUSIC]`/`[LOUD]`; the look ran on the one mostly silent candidate and its `[SEEN, nothing happens: …]` matches the sheets (map mission, wrecked SUV, phone texts; it rightly says the crash is not shown). Grade gave 2 weak, so no Short: a live job (daemon) would keep the best one, held. 17e was built 2026-11-22 (you chose to build it before the live-cut check).
- Defaults taken in 17d (change them if you disagree): the look uses the review model (`settings.models.review`, like the framing director; no setting of its own); a look without a payoff is tagged on the moment's first sentence; a moment needs at least 2 tiles, so a sheet always has 2 or more; the queue estimate is a fixed 120 s (`look` in `estimate.ts`, a guess until real jobs are timed).

**17e. Look for VOD links (2026-11-22, not committed).**
- A link's job (sections mode) now looks too. The look step downloads only the chosen moments' windows (`sectionRanges` over their spans: ±10 s, merged when closer than 30 s) into `look/video/`, makes the sheets from them, and deletes `look/video/` afterwards (also when the step fails, and before it starts, so a killed run's files are never reused). One page read per look, like fetch-video.
- `fetchSections(ctx, jobDir, { url, ranges, dir, format, skipUnusable? })`: the folder (and its `info.json`) and the format are parameters. fetch-video passes `video` and `SECTION_FORMAT`, so its params and version are unchanged and no cached job downloads again. With `skipUnusable` a section that downloaded but can't be used (`MediaError`: cut short, out of sync) is logged and left out; the look of a moment it held is skipped (`MediaError` from `locate`, like a `SchemaError`). yt-dlp errors (rate limit, login, failed download) still stop the job.
- `LOOK_FORMAT`: the 480p HLS variants of `SECTION_FORMAT`, then `SECTION_FORMAT` itself. Checked with `yt-dlp -F` on 2026-11-22: Twitch (2932350457) and Kick (a current kaysan VOD) have a combined 480p HLS stream; YouTube has 480p avc1 HLS video plus HLS audio. Both Kick VODs in past jobs were already deleted.
- Cache: a link's look now has the same inputs as a whole file's, except `media.json` and `audio.wav` (for aligning) in place of `probe.json` and `source.mp4`; params add the url and format. A whole file's look keeps its exact params and inputs (no re-run).
- Not changed: the queue estimate for `look` stays a fixed 120 s, now low for a link's job (up to 8 short downloads at 480p plus alignment).
- Tests: look on a link (4: downloads only the windows into `look/` at 480p and deletes them; leaves `video/` and the fetch-video manifest alone; skips a look whose window can't be aligned; a failed download stops the job and still cleans up). The fake yt-dlp/ffprobe/ffmpeg stream moved from `fetch-video.test.ts` to `steps/test-stream.ts` so both use it. `pnpm check` green (1,094 tests). Simplifier pass applied (plain params instead of a bundle type, one loop, `skipUnusable` flag, one less test).
- Not checked on real video: a link's job with a mostly silent moment should show `[SEEN …]` lines in its rank prompt (`pnpm snip inspect`).

**17d. Look: Claude describes the silent candidates (2026-11-21, not committed; fixture pending, see For the user).**
- New step `look` between merge and rank (`steps/look.ts`, the review model). It takes the merged moments at least half silent (silent sentence seconds over the moment's sentence seconds), the best 8 by `score`, and asks Claude once per moment with images (`runLlm({ imagesDir })`, like the framing director). A `SchemaError` costs only that look. It always writes `looks.json`; a link's job (sections mode) writes an empty one, since it has no video before design (17e).
- Sheets (`look/sheet.ts`, pure, tested as arrays): one frame every 2 s of the moment's spans, at least 2 and at most 18 (`spreadTimes`, widened to plain ranges), split evenly into 3×3 sheets of 512×288 tiles from `source.mp4` (`readVideoIndex` + `locate`). Each tile is stamped `#N h:mm:ss` with the source clock. Checked on the bundled ffmpeg 8.1.2: drawtext has `start_number` and `%{pts\:hms\:offset}` works, but each tile is its own seeked input stamped with literal text and joined by `xstack` (a moment can have several spans and a long one is sampled, which a counter or a pts offset can't number). A sheet was rendered from a generated test clip and looked right.
- Schema `shared/src/look.ts`: `lookAnswerSchema(tiles)` (`seen` 1–300 chars, `visible`, `payoffTile` 1..tiles or null) and `LooksSchema` (`id`, `sentence`, `seen`, `visible`, `payoffAt`). Code maps the payoff tile to the word or tick playing at its time; the look is tagged on that word's sentence, else on the moment's first sentence.
- Tagger (version 6): `namedTagger` reads `looks.json` when it exists; a sentence gets `[SEEN: … | payoff ·{5512}]`, `[SEEN: …]`, or `[SEEN, nothing happens: …]`. Discover does not see looks (it runs first). The look step deletes its old `looks.json` before it runs, so an earlier look never shows in its own prompts.
- Cache: `looks.json` is an input of rank, grade, design and `REVIEW_INPUTS` (judge shares it), not of `TAG_INPUT_FILES`. Queue: `look` in `estimate.ts` (fixed 120 s) and in the app's "Find moments" phase.
- Prompts: new `look-system.md` and `look.md` (facts only, one or two sentences, the moment's tagged lines for context, big game text like WASTED or BUSTED). A `[SEEN]` legend line in `grade-system.md`, `design-system.md` and `rank.md`; the grade evidence rule now counts a `[SEEN]` that saw something happen, but never on its own, and a moment the look saw nothing in is not `strong`. `pnpm eval` has no silent or live case.
- ADR-0004 amended: the look names a tile, code maps it to a word.
- Tests: look step (7: only mostly silent, stops at 8 best, empty when none qualify, empty for a link, maps the payoff tile to its word, tags a look without a payoff on the first sentence, skips only the look answered out of shape), sheet (8), tagger (3), rank re-runs when `looks.json` changes; phases count updated. `pnpm check` green (1,086 tests). The simplifier pass was done by hand (no Agent tool in this run): the look step's video input is just `source.mp4`.
- `fixtures/llm/look.gta-silent.json` and its `recorded.test.ts` case recorded 2026-11-21; the look was checked on one real GTA live cut (see For the user).

**17c. Wordless Shorts are legitimate (2026-11-21, not committed; fixture pending, see For the user).**
- `designSchema`: when ticks that play (`tickShare`, `shared/transcript.ts`; an interior tick is a cut pause and doesn't count) are at least half of the hook and segment seconds and `hookOptions` is empty, the error "a Short with little speech needs hookOptions that say what is happening" goes back to Claude. Design version 5.
- Compilations: `jobCandidates` skips a Short whose `streamWords(edl)` is empty (its clips are word ranges).
- Prompts (wording only, no schema Claude returns changed): `design-system.md` (open on the action, the event may be the payoff, end on the action's last tick, hook options required for a mostly silent Short, a tick may be the thumbnail, the narrator speaks over ticks that play but not over the event's sound, a reveal's hook may be ticks, a guess may freeze on a tick); `grade-system.md` (a mostly silent moment is `strong` only with [CLIPPED], [CHAT] or a game sound, else `maybe`; untagged silence is `weak`; [LOUD] alone proves nothing); `discover-system.md` ("a strong opening line or event"); `review-system.md` (checks 1, the "talking is the content" note and `drop` allow a Short without speech or a face when the action is in view); `judge-system.md` and `judge.md` (few or no words is normal; the ending by the picture, the context by the on-screen text); `framing-system.md` (the streamer, who may be silent); `live-cut.md`, `live-design.md` ("these words and ticks"). `pnpm eval` has no silent or live case.
- Tests: edl (5: hook options required, a cut pause is not silence, a cut pause does not count toward the length, a hook of ticks, a guess frozen on a tick), design step (a tick-only moment end to end, through the repair retry), compilations (skips a wordless Short). `pnpm check` green (1,067 tests). Review fix: `tickShare` leaves cut pauses out of the length too, so speech around a long cut pause can no longer hide mostly silent ending ticks. The simplifier pass was done by hand (no Agent tool in this run); nothing to cut.
- Pending: `fixtures/llm/design.silent-moment.json` and its `recorded.test.ts` case (needs a real re-run job; see For the user above).
- Not checked on real video yet: a live cut with no speech around its spike ends as a held Short with hook text (the plan's 17c/17d check).

**17b. Silence gets an index (2026-11-21).** Ship with an empty queue: any job that runs again (Retry, a queued job, one stepped aside for a live cut) rebuilds `transcript.json`, every index shifts and every later step runs again. Finished jobs keep their old transcript.
- `analysis/silence.ts` (pure): every gap of 3 s or more (before the first sentence, between sentences, after the last up to the source's length, or a whole file without speech) becomes silent sentences of at most 10 s, each of about 1 s ticks. `buildTranscript(asr, turns, durationS)` interleaves them and numbers words and sentences once; `speakers` counts spoken words only. `transcriptStep(mode)` reads the length from `probe.json` (full) or `media.json` (links); version 3.
- Signals: `peakLufs`, the loudest 0.1 s sample of a sentence (optional in `SignalsSchema`); signals version 3.
- Tagger (version 5): the `[—]` gap lines are gone; a silent sentence is its own line, `[1203] (12:15–12:22) no speech [LOUD] [CRASH 1.2s]`, and the word view adds `·{5510–5516}`. Event rules run over spoken sentences as before (laughter after a joke and `just before` stay put); an event that starts in silence is also tagged on its silent line. Chat goes on the last spoken sentence in the spike's span, else the last silent one. `[LOUD]`: the median counts spoken sentences only; a silent sentence is loud when its peak is 6 LU over the median peak of the silent sentences within ±60 s (`ponytail:` constants, tune on the first GTA jobs). Tags keep one order on every line, so `[LOUD]` comes first (the plan's example put it last).
- Discover: the empty check now only fires for a file too short for one silent sentence ("the video is too short"). `spikeCandidate` is unchanged and now takes the silent sentences around a spike.
- Guard: a trim, hook pick or Fix & recheck answers 409 "the job is running again" unless the job is `done`. `healClip` moved into `api-edits.ts` and shares its checks (freed, decided, not done) with the edits; this also keeps `api-jobs.ts` under 300 lines.
- Prompts (format only): `[—]` became indexed `no speech` lines in `discover-system.md` (plus: a tagged no-speech line is often the moment, never pick untagged silence), `grade-system.md`, `grade.md`, `rank.md`, `design-system.md` (the tick rule under rule 3, and narration anchors in silence) and `review-system.md` (the tick rule applies to a fix). No schema Claude returns changed, so no fixture was re-recorded. `pnpm eval` has no silent or live case.
- ADR-0004 amended: silence is indexed as ticks.
- Tests: silence (5), transcript (2), signals (1), tagger (8, and the old gap test removed), discover step on a speechless job, live-cut around a silent spike, api: refuse an edit and a fix while the job runs. `pnpm check` green (1,060 tests). The simplifier pass was done by hand (no Agent tool in this run): `transcriptStep` reads both length files with `MediaSchema`.
- Not checked on real video yet: on job `2f9fcea90c97`, `pnpm snip inspect` should show indexed no-speech lines with their tags around a known crash and a discover prompt about 20 % larger; re-run one talk-heavy job and compare its Shorts' lengths with before (no new dead air).

**17a. A tick-tolerant editor (2026-11-20).** No transcript has ticks yet, so nothing re-runs and no version is bumped. `Word` and `Sentence` take `silent: true` (a tick: about 1 s without speech, empty text and speaker, confidence 1). Pure helpers in `shared/transcript.ts`: `spokenBefore`, `spokenAfter` (one loop each way, no slice: tighten calls them on the whole transcript) and `interiorTick`.
- Editor: `tightenRange` drops interior ticks, so the pause between spoken words is cut, held for a game sound or kept as before; ticks at a range's edges play. `toRun`'s neighbours, `isLoneFiller`'s pauses and `holdEnding` look at spoken words only, so the crash lead-in and the 0.4 s ending hold still work with ticks around. Captions skip ticks (the thumbnail may sit on one); `speakerOf` ignores them; `isAction` counts every tick as speechless.
- Checks: `endsThought` accepts an ending on a tick or before one. A narration word anchor's room runs to the next spoken word (capped at 4 s); an anchor on a tick that is cut is an error. Merge's unclear share counts spoken sentences only; judge writes `(no speech)` for a wordless range. `test-transcript.ts`: a row with empty text is a silent sentence of 1 s ticks.
- Not done: `evaluate.ts:72` (pass spoken words to `matchClip`). `matchClip` already drops words whose text normalises to empty, so ticks never reach it; a filter there would do nothing.
- Tests: tighten (6), compile (3), edl (2), narration (2), action, merge and judge (1 each). No prompt or schema Claude sees changed. Not checked on real video yet: re-render one finished job and compare its EDLs (the plan's 17a check; they must be identical).

**Before Phase 17.** Phase 15 resumed (2026-11-18, user decision: Speed streams GTA 6 live). 15c and 15d are built together, without new tests or a dry run (the user's call). Phase 16 is built; its real-video checks are still to do.

**Fixes (2026-11-20).**
- Compilation pick failed twice on "clip lasts 14.3 s": Claude saw only when each line starts, so a stretch ending on a long last line ran past 12 s. Each line now shows its start and end (`(22.5–28.2 s)`), and the clip-length error gives the stretch's times, so the repair try has the numbers. The compile prompt is changed; `pnpm eval` has no compile case.
- fetch-audio deleted every download of a Twitch VOD: its audio honestly ran 61+ s past the listed 4 h 41 min, over the 60 s "doubled download" slack. That check now runs only when yt-dlp resumed a `.part` (the only way a file comes out doubled).
- Compilation compose failed "No downloaded video covers 38.4–48.3 s": `compEdl` summed clip lengths unrounded (48.267000000001914), past the joined video's rounded 48.267. Each clip's place is now rounded to the ms. Checked by rendering the failed job's copy: a 48.1 s Short.
- Live clips record each niche's biggest live focus stream first (`pickRecorded`, live.ts): with 2 recordings, one streamer and one vtuber. A niche with nothing live gives its slot to the biggest of the rest. Vtubers still need the focus game (GTA 6) for now (user decision).

**Live clips hardening (2026-11-19).** Plan: docs/plans/2026-11-19-live-hardening.md; ADR-0015. Launch night (Speed on YouTube, Kai Cenat on Twitch) logged ~200 chat spikes, cut 11 and made 0 Shorts. What was found, and what changed:
- **A live cut always yields a Short.** Four gates deleted every moment of a two-minute cut; 21 of 24 failed "unclear words", which is the alignment score (0.50–0.62 on game audio against a 0.6 cutoff).
  - `pipelineSteps` gets `live` (`moments/live-cut.ts`, from the job's `live_moments` row, `liveMomentOf`).
  - Merge keeps a failed check as `flags` on the candidate: a live cut drops nothing; a VOD still drops `context` and `length`, and `unclear` only flags (merge version 4).
  - `pickGraded` (`moments/pick.ts`): the strong moments; for a live cut otherwise its best-ranked `maybe`, else its best-ranked moment, flagged with the grade. A live design may not `skip`; a live review keeps a Short it would drop, flagged.
  - The judge appends the flags as `moment` failures (`HOLD_KINDS`), so the Short is `held` and shows in Review with its reasons; the heal runs only for the judge's own failures, and "Fix & recheck" is hidden for a `moment`-only hold.
  - Skipped designs stay listed in `rendered.json`, and `noShortsReason` gives the grades, so a job with no Shorts says why.
- **Live first.** The idle gate is gone (`idle.ts`, `live.idleMinutes`). `runNext` steps a running job of another kind aside when a live cut waits; it resumes from its manifests. A job you started with Start now is not stepped aside. Retry keeps `origin = 'live'` and clears the old step states (a migration restores the jobs retried before). A runner that throws can't leave a `running` row.
- **No broken clip.** YouTube live has only separate video and audio streams; on launch night the audio input died and ffmpeg went on writing video. `parseProbe` now needs an audio stream with channels. Each minute `recorderFault` probes the newest finished segment and restarts a stalled or audio-less recorder; `cutSegments` probes the cut (video, audio, ≥ 60 % of the span) before a job is queued.
- **A Short ending on the source's last word renders** (2026-11-19, after 1.8.0). The 0.4 s end hold ran past the file (140.4 s asked of a 140.16 s cut), so render failed with "No downloaded video covers…" on every retry. `compileIntent` now stops every run on the source's last whole frame (`CompileInput.sourceS`, from `probe.json`). Not yet re-run on the failed cut (its job was deleted).
- **Best spike first** (`daemon/live-cut.ts`): moments wait while their recording lasts (pure `triage`); one live job per channel in the queue; 20 cuts per channel per day, failed jobs not counted (was 9 for all channels, failures counted: it ran out at 02:54). A moment never cut is logged with the reason.
- **Pause and Stop.** Queue: "Pause live clips" (the Live clips switch; recordings stop at once) and Stop / Record on each stream under Live now (`POST /live/<source>/stop|record`; in memory until the stream ends).
- **Live context.** The cut's spike becomes its `chat.json` (`liveChat`), so `[CHAT ×n]` and merge's chat slots work; `prompts/live-cut.md` is added to discover, grade and design and `live-design.md` to design, for live cuts only; the streamer's name is the cut's channel. With no moment found, the sentences around the spike are one (`spikeCandidate`).
- **Resilience and disk.** A failed "is it live" check no longer ends a watch for 5 minutes (it deleted the recording); a stream that ends with moments still waiting keeps its watch until they are cut (`drainWatch`), and a Stop or Pause logs the ones it gives up; a recorder that can't start no longer skips that minute's cutting; a dead chat reader restarts alone; a bad chat line counts nothing; `daemon.log` lines carry the time; `live.ts` is split into `live.ts`, `live-watch.ts`, `live-cut.ts`. Hourly `dropLiveCuts`: a cut is deleted once its job made a Short, or after 7 days; the chat file goes with its stream's folder.
- Tests: `live-record`, `live-cut` (daemon and core), `db/live-moments`, `pick`, and cases in merge, design, review, judge, fetch, jobs, runner, cleanup, no-shorts, youtube-chat. `pnpm check` green (1,021 tests). `live.ts` and `live-watch.ts` (the tick and one stream's watch) have no tests of their own: their pure parts are tested, the rest needs a real stream.
- Reviewed by the `code-reviewer` and `simplifier` agents; their findings were applied, except: a live Short is still lost when the review's re-render fails or Claude declines the design twice (each shows its reason), and the stall check misreads the repeated hour of a DST change (not this PC's time zone).
- Installer: version 1.8.0 (from 1.7.9).
- Not checked on a real stream yet: a spike through to a held Short and its post; the recorder restart on lost audio; pre-empting a VOD job mid-render; Pause and Stop; a chat reader restart. The live prompts are not covered by `pnpm eval` (its set has no live cut).
- Known limits: most live Shorts will be held until the "unclear" cutoff is calibrated; worker timeouts are still 12 h / 3 h; the stopped-streams list is lost on a daemon restart; ffmpeg's `-xerror` is not used (unverified on Twitch ad breaks).

**15c + 15d. Live clips (2026-11-18).** Plan: docs/plans/2026-11-16-phase-15-gta-live.md, changed as below. Settings › Automation › Live clips: on by default; 3 live Shorts per channel each day; chat spike ×3.
- **Watching (`daemon/live.ts`, every minute):** an allowed source is watched when it is live in the focus game (`live-streams.ts`):
  - Twitch: Helix `streams` game id or title;
  - Kick: channel API category or title;
  - YouTube: the channel's `/live` page and its title, with no quota.
- **Chat (`live-chat.ts`), counted per wall second:**
  - Twitch: anonymous IRC.
  - Kick: Kick moved chat from Pusher to Centrifugo in Oct 2026 and that needs a token, so its history API is polled every 3 s. A full page is filled at the page's rate.
  - YouTube: yt-dlp's `live_chat` follows the chat into a file, which is read each tick.
- **Spikes:** `chatSpikes` (now with a ratio argument) runs on the last 20 min after 5 min of warm-up. A spike is a `live_moments` row and a "live" alert.
- **Cutting (`live-record.ts`):** no VOD probe. Every live source is recorded with ffmpeg as 10 s `.ts` segments (YouTube live has separate video and audio streams) and the last 20 min are kept. A moment is cut 90 s before to 45 s after into `<data>/live/cuts/<at>/<stream title>.mp4` and queued as an `origin: 'live'` job.
  - The cap is 3× the daily posts, and only one live job per source waits in the queue.
- **1.7.7 fixes (same day):** 11 recordings at 1080p60 starved the Wi‑Fi (~15 Mbps), so segments came out 2–4 s long with gaps. Now only the `live.record` biggest streams (viewers, default 2) are recorded; the rest are listed as skipped. YouTube's chat is a ~5/s sample, so its spike threshold is scaled (3 → 1.7). While any focus stream is watched, discovery and found-stream jobs wait. The Queue shows **Live now**: viewers, chat per minute, recording, warm-up and moments (`GET /live`).
- **Running:** live jobs go first and ignore the night window. (Until 2026-11-19 they also waited for an idle PC, `idle.ts`; see the hardening entry above.)
- **Posting:** a cleared live Short gets a post at now + 20 min, outside the slots, up to `live.perDay`, and uploads in the same poster tick. More wait for a normal slot. The credit is the source's channel link.
- **No double posts:** `Metadata.startedAt` (yt-dlp `release_timestamp ?? timestamp`, Kick's start time) and the live cut's start turn spans into wall times. The poster treats a VOD Short that overlaps a posted live Short from the same source as a repeat.
- Checked live on 2026-11-18 on Speed's YouTube GTA 6 stream: live detected, about 6 msg/s counted, 1080p60 segments recorded, a 40 s cut with audio. Not checked: a real spike → posted Short, Twitch and Kick live, a stream longer than its HLS link lasts.
- Also: Queue › Delete on a failed job (and "Delete N failed jobs"). It removes the job and its folder, unless a Short of it is on YouTube.
- Known limits: Twitch's anonymous HLS can record mid-roll ads, and YouTube may sample a huge chat (lower the spike ratio if no moments show up).

**Rolled format and narrator (2026-11-18, user decision).** Code rolls each Short's format (single, reveal or guess, evenly) and its narrator (about half; a guess always has one) in `steps/short-plan.ts`, seeded by job and Short so a rerun rolls the same. The design prompt names them (`{plan}`); Claude tells a rolled reveal or guess as a single when the moment doesn't fit, and writes `narration: []` when there's no narrator (`designSchema`'s plan check). Design version 4. The design fixture was not re-recorded: it is a narrated single, which the tests fix as the plan. Format mix (16h) still caps twists per day, so raise it if twists wait.

**16h. Format rotation (2026-11-18).** Each Short has a format family: single, twist (reveal or guess) or compilation. Settings › Automation › Format mix sets how many twists (0–3, default 1) and compilations (0–2, default 1) each channel posts per day; 0 compilations also stops making them.
- **Posting plan:** it never schedules two twists or two compilations in a row, and keeps each to its daily cap (counted per local day). One that doesn't fit waits for a later slot; singles are unaffected. The plan's rule is "never two of the same format in a row"; singles are most Shorts, so applying it to them would leave slots empty.
- **Openers:** when a job starts, the daemon passes the channel's last 10 posted narration openers (each post's start line, or its first line) to the design prompt, and narration rule 11 says to open differently. They are not a design step param, so a resumed job doesn't redesign because other Shorts posted since.
- `designStep` takes an options object now. The design fixture wasn't re-recorded: the schema is unchanged and only wording was added.

**16g. Shorts research (2026-11-18).** A new Research screen (sidebar, above Sources) searches YouTube for the Shorts doing best right now: today, this week or this month. The daemon (`POST /research`; its router matches only paths, so this is a JSON body instead of the plan's GET query) makes one `search.list` (short videos by view count, published in the window), then `videos.list` and `channels.list`, using a connected channel's login. It keeps only real Shorts (≤ 180 s, and `/shorts/<id>` doesn't redirect to `/watch`) and scores each 100 × (0.55·pct(momentum) + 0.30·pct(outlier) + 0.15·pct(engagement)) as in the plan. Each search records 102 units in the poster's quota ledger (Google's docs now also list search under a separate bucket; 102 is the safe count), and answers are cached for 30 min. Not checked yet: one real search in the app.

**16f. Trim and nudge in Review (2026-11-18).** Review has −1 s / +1 s buttons for the Short's start and end. The daemon moves the first range's start or the last range's end to the word nearest that time. The edit moves at least one word and never leaves the moment's window (the downloaded video), and the format rules still have to hold (e.g. the hook plays once). It then renders the Short again in the background and saves the intent as its fix. The 16c hook pick now takes the same path (`refixShort`, `POST /clips/:job/:nn/trim|hook`). Both refresh the Short's listed length, are refused while a render runs or once you decided, and don't run the safety check again. A narration line whose word is trimmed away is dropped. Not checked yet: trimming a real Short in the app.

**16e. Top 5 ranking and themed montage across VODs (2026-11-18, ADR-0014).** Every Short render now also writes `shorts/NN.clean.mp4` in the same ffmpeg run (no captions, hook, narration or music), so compilations work after sources are freed. Deleting a published Short's video deletes its clean copy too.
- **The daemon** checks hourly and queues one `comp:<date>` job a day. It needs a channel niche with at least 5 candidates. A candidate is a Short that cleared the check or that you approved, from a done job in the last 7 days. Its source must be allowed and posting, its clean copy must still exist, and its stream title must match the focus game.
- **One Claude call** (`compile{,-system}.md`) picks a 5-clip ranking (counting down) or a 4–6 clip montage. Each clip is a word range into that Short's own words, with a slot label, a reaction caption and an optional narration line. The schema checks 2.5–12 s per clip and 20–55 s in all.
- **Compose** cuts the ranges from the clean copies, joins them at 1080×1920/30 fps and renders them with the normal renderer. Narration and music reuse the 16a/16b steps. The title band, the 5→1 list, the reaction box and the streamer names are ASS overlays (`RenderEdl.overlays`).
- **Review:** the compilation Short is never judged; it waits there for you.

A real-ffmpeg test renders a Top 5 from 5 generated clean copies. A real pick was recorded (`fixtures/llm/compile.streamers.json`: a ranking from 10 real Shorts). Not checked yet: one ranking from ≥ 5 judged Shorts across 2+ VODs. Shorts rendered before this have no clean copy. Its YouTube description credits every streamer and stream link it cuts from.

**16d. Suspense reveal, first look, freeze and guess (2026-11-18).** The intent gets `format` (`single` | `reveal` | `guess`) and `freezeAt`, checked by `designSchema`.
- **Reveal:** the `hook` is the payoff. It plays first, blurred (`boxblur=20:2` per piece) and with no captions, under the start line. Then a segment plays it again, clear. A reveal must replay its hook; any other format must not. The thumbnail and the punch-in beats skip the blurred tease.
- **Guess:** `freezeAt` is the last word of a segment before the last. That run's last piece holds its frame (`tpad` clone, with `apad` silence) for the line at `freezeAt` + 0.6 s, or 1.5 s without a line. "WHAT HAPPENS NEXT?" shows in the hook box, the line's kept pause is dropped (the hold is its room), and the narration check gives that word 4 s.
- **First look:** a new `discovery` moment kind (grade and discover prompts; 15–35 s) told as a narrated single. No new render code.

Output timing now goes through `pieceS`/`placedS` (source span + freeze) in captions, beats and narration. A real-ffmpeg test renders a blurred tease and a 1.5 s hold, and both streams come out 8.5 s. The fixture was re-recorded again (Claude picked "single" for that moment). Not checked yet: one reveal and one guess Short from a real GTA VOD (plan verification).

**16c. Hook scorer (2026-11-18).** Design now returns `hookOptions`: 3 on-screen hooks from different formulas (question, stakes, POV, number, curiosity, challenge), or `[]` when the opening words need none. The pure scorer `edl/hook-score.ts` follows the plan's table: it starts at 50, adds or takes points for length, a digit, `?`, you/bro, power words, spoilers, stock phrasing and AI phrases, and clamps to 0–100. The best option becomes `hookText` (the first one on a tie). Review shows the options under the Short's facts. Clicking one renders the Short again in the background with that hook (`rehookShort`, `POST /clips/:job/:nn/hook`, sharing heal.ts's runner, so "Rendering…" shows). The edit is saved as the Short's fix only after the render works. It only works before you decide and while the source video is on disk, and the daemon accepts only the Short's own options. Intents saved earlier read as `[]`. Fixture `design.game-stream.json` was re-recorded (Opus 5.5): 3 options, and the scorer picks "Better than the genre's king?". Not checked in the app yet: picking a hook on a real Short.

**Kick downloads: around yt-dlp's broken kick:vod (2026-11-18, user report).** Every Kick job failed at fetch-audio with `[kick:vod] … NOT_FOUND`: yt-dlp (stable and nightly 2026.11.17) asks `web.kick.com/api/v1/stream/<id>/playback`, which answered NOT_FOUND for all 4 LordKebun VODs tried, while Kick's `kick.com/api/v1/video/<id>` still gives each VOD's HLS link. `runYtDlp` now swaps a Kick VOD link for that HLS link (`kickSource` in `discovery/kick.ts`, Zod-checked; on an API failure it keeps the page link, so a yt-dlp fix still works). yt-dlp reads it as a plain stream: the same formats (no audio-only, so `wa*` picks 160p as before), duration known, and sections download (checked: 8 s at 1080p). The metadata step reads a Kick VOD's title, channel and date from the same API (yt-dlp's metadata hit the same bug). Live check on the failing VOD: 160p, 29,344 s, its title. Step params still hold the page link, so cached steps stay. Not checked yet: retrying the failed job from Queue.

**16b. Music bed + ducking (2026-11-18).** `steps/music.ts` (after narrate): gives each designed Short a track from `<data>/music/` (tracks you drop there; the plan's `assets/music/` would be replaced by every install), else the worker's numpy loops in `<data>/music/generated/` (`music.py`: phonk, lo-fi, synthwave, 16 bars, made once per PC; no Content ID). A job's Shorts take the tracks in turn from a point its id picks, so two in a row never share one; each starts at a hash-picked offset in the first minute. The track is copied into the job (`music/`) and measured once (loudnorm), into `music.json`.
- Render (version 26, `render/music.ts`): the track loops (`-stream_loop -1`, trimmed from its offset), sits 18 dB under the stream's measured level, ducks 12 dB under speech (caption words and narration lines merged when ≤ 0.5 s apart, at most 40 stretches, 0.25 s ramps; the same `duckGain` as the narrator's), fades 0.6 s in and 1.2 s out, then loudnorm. The loudness pass measures without the bed (render sets the bed from it; it adds under 0.1 LU). A silent stream gets no bed. The real-ffmpeg render test renders a Short with a looped bed.
- Not checked yet: listening to the loops (made, −17 to −22 LUFS) and a real job's Short with music. A repeat across two jobs is still possible (`ponytail:` in `pickBeds`).

**16a. Narrated single Shorts (2026-11-17).** ADR-0013. Design (version unchanged; its prompt changed, so it reruns) returns 1–4 `narration` lines anchored to "start", "end" or a word index (`shared/narration.ts`); `designSchema` checks a budget of 2.7 words per second of room (4 s for start and end, the source pause after the word otherwise, at least 3 words), so a bad line goes back to Claude.
- Placement (`edl/narration.ts`, pure): a word line plays in the pause after its word, which `tightenRange` keeps for it (`holds`); a start line gets a pre-roll before the first word, an end line a tail after the last. Overlaps wait for the line before; a line that would then run past the end is dropped and the render step logs it. Under a line its words replace the stream's captions.
- Narrate step (`steps/narrate.ts`, after design): speaks each distinct line of the designed Shorts once per voice (`narration/<hash>.flac`, `narration.json`). ComfyUI starts on port 8388 for the step and stops after it (`narration/comfy.ts`, through the Runner, so a job cancel also ends it). Worker `speak` (`breeze.py`, `comfy.py` ported from lasttake): VoiceClone, then frees Breeze, hears each line back with WhisperX (80% of its words) and speaks a garbled line again with the next seed, up to 3 tries; then aligns each line's own text for caption times.
- Render (version 25): clips are extra inputs after the audio cuts; the stream ducks 12 dB under each line (60 ms in, 400 ms out) with a volume expression instead of the plan's `sidechaincompress` (exact depth whatever the voice's level); lasttake's de-esser and compressor on the voice; the loudness pass measures the same mix. The real-ffmpeg render test now renders a narrated Short too.
- Settings › Narrator: "Narrate Shorts" (default on) and "Narrator voice": Design 4 voices (VoiceDesign from one American-narrator instruction, ~25 min, refused while a job runs), play them, Use this voice (`<data>/voice/reference.flac` + `reference.json`). Without a picked voice or Breeze, Shorts ship unnarrated; System checks list Breeze as optional. The plan's "live jobs skip narrate" waits for 15c (no live jobs yet).
- Review fixes keep the line texts (review-system prompt); a rewritten line has no clip and is left out.
- Fixture `fixtures/llm/design.game-stream.json`: a real design call on a LIRIK stream (start + end lines). `pnpm eval` not run (hours per VOD).
- Not checked yet: designing and picking a voice in the app, the heavy worker test (`uv run --directory worker pytest -m heavy -k speak` with ComfyUI on 8388 and a picked voice), and one finished GTA job re-run end to end (narration in quiet beats, ducking, captions, -14 LUFS, ComfyUI stopped before the next WhisperX job).

**Phase 15 paused (2026-11-17).** 15c and 15d (docs/plans/2026-11-16-phase-15-gta-live.md) resume after Phase 16. Still open from Phase 13: 1.7.1 is installed (checked 2026-11-16); install 1.7.3 (built 2026-11-17, with 15b, 15e and the waiting banner) before Nov 19; run the launch-day checklist in docs/plans/2026-11-09-phase-13-gta-launch.md (13f plus 13l) on Nov 19.

**Installer 1.7.3 (2026-11-17).** Version 1.7.3 (from 1.7.2, which was built before 15b, 15e and the waiting banner); `pnpm check` green; `packages/app/dist-installer/Snipster Setup 1.7.3.exe` built. The bundle has the chat readers, the grade step and its prompts, and the `[CHAT]` legend. 1.7.2 stays next to it as the fallback. Not done yet: installing it, turning "Only this game" on, and checking Queue and the waiting banner.

**15e. A quality bar instead of 6 Shorts per VOD (2026-11-17).** Plan: docs/plans/2026-11-17-quality-bar.md; ADR-0011; research: docs/research/2026-11-17-gaming-shorts.md (mostly vendor blogs, said so).
- `steps/grade.ts`: one Claude call (rank model) between rank and design grades every merged moment `strong | maybe | weak` with a kind (`chaos | reaction | rp | clutch | talk`), and writes `grades.json`. `talk` instead of the plan's `other`: VTuber and podcast-style sources run the same step, and a gaming-only rubric would have graded all their talking weak.
- Design (version 2) takes only ranked moments graded strong; a moment the grades left out counts as weak. `shortsPerVideo` is now a cap (Settings: "Shorts per video, at most"). The kind's length (`KIND_LENGTH_S`: chaos, reaction and clutch 12–30 s, rp 30–45 s, talk 15–35 s) goes into the design prompt, and design-system rule 4 points to it. Queue: grade sits in Find moments (~60 s).
- Spoilers stay allowed (the user's 2026-11-16 decision; Rockstar takedown reports are in the research note).
- Eval: not a `pnpm eval` run (only `caseoh-stream` is cached; the rest need hours of re-analysis, and the eval doesn't score grades). Instead grade was run for real on the cached CaseOh eval job against your 26 Short ratings. The first prompt graded raw stretches: 2 of 15 matched "good" Shorts were strong, so it would have kept 1 Short. The prompt now grades the best Short an editor could cut: 13 of 15 "good" are strong (8 of 16 moments), and a dull FNaF VTuber stream still has 0 strong of 4. The fixture `fixtures/llm/grade.game-stream.json` is that FNaF answer.
- Not checked yet: a full `pnpm eval`, and a real GTA job end to end. Watch for streams that now give 0 Shorts.

**Schedule one Short from Review (2026-11-17, user request).** Review › Approved has a Schedule button on each Short that posts to YouTube and has no live post (none yet, or cancelled): `POST /clips/:job/:nn/schedule` → `scheduleShort` (daemon/poster.ts) gives it its channel's next free slot up to 14 days out; a cancelled post is replaced only once a slot is found. Review now reloads when posts change (`covers` in lib/use-live.ts), so labels no longer go stale. Same day, at the user's request, the 19 scheduled posts from Nov 19 on were cancelled to keep those slots for GTA 6 (cancelled posts are never re-planned). Installer 1.7.5.

**Turned-off sources' Shorts still post; "Not uploaded" filter (2026-11-17, user request).** On 2026-11-15 the user asked to turn off every source not streaming GTA 6; 58 sources went not allowed, and their approved Shorts sat in Review › Approved as "Waiting for a slot" forever (Posts' banner said 0). ADR-0012: Allowed now only stops new jobs (discovery, `POST /jobs`, the runner); `planPosts`, `dueUploads` and the upload blocker no longer read it (`Candidate.allowed` is gone). "Post to YouTube" off still stops posting, mid-run too. `/clips` gives each Short `postable` (its source's `post`); one from a Drive-only source without a post reads "Drive only". Review › Approved has "All N / Not uploaded M" (`notUploaded` in `lib/review.ts`: postable and waiting, scheduled or uploading). The user's 28 VTuber sources are Allowed again (set through the daemon API; backup `snipster.db.bak-2026-11-17-vtubers-on`). Installer 1.7.4.

**Posts: Shorts waiting for a slot (2026-11-17, user request, outside the phase plan).** The poster plans only today and tomorrow, so cleared Shorts past those slots were invisible. Posts › Upcoming now shows "N Shorts waiting for a slot" (per channel) with a "Schedule them" button that gives them the free fixed slots up to 14 days out, once (the user picked this over posting outside the slots). `waitingShorts` in `core/posting/plan.ts` shares `planPosts`' queue and leaves out Shorts that repeat a posted one (they never get a slot). Daemon: `waitingCount` and `scheduleWaiting` in `poster.ts`, `GET /posts/waiting` and `POST /posts/waiting/schedule`. App: `screens/posts/Waiting.tsx`. The neon sidebar logo the user missed is already in 1.7.2; 1.7.1 is installed (its bundle has no `#d4ff3f`). Not checked yet: the banner in the running app.

**15b. Chat spikes on VODs: Twitch, YouTube and Kick (2026-11-17).**
- Twitch probe (run by hand: Claude Code's permission check refuses the unofficial GQL call). `VideoCommentsByOffsetOrCursor` with the current hash works, but cursor paging fails with `IntegrityCheckFailed` from the first next page. Offset mode passes: 200 calls in a row on a summit1g VOD, ~0.5 s each, no failures. `core/discovery/twitch-chat.ts` `twitchVodChat` walks forward by offset only (no login, Twitch's web client id). It counts each message in its second and re-reads a quiet page's last second; a full page under 10 s fills and skips 10 s at the page's `createdAt` rate (ms precise), as on Kick. An integrity error throws `TwitchError`, so the job goes on without chat. Fixtures in `fixtures/twitch/comments-*.json` are trimmed to offsets and times (no viewer names or messages); the busy page is hand-made.
- Probes. YouTube: `yt-dlp --skip-download --write-subs --sub-langs live_chat` on `baelz-yakuza7` (4h16) gave 22,359 lines in 3 min (45 MB), every one with `videoOffsetTimeMsec`. Kick: `kick.com/api/v2/channels/<channel_id>/messages?cursor=<µs>` gives the 25 messages before the cursor and the next page's cursor, with no login (the VOD list's `channel_id`, not the chatroom id). Six requests at once got HTTP 429 within minutes; 400 in a row (~1.3 s each) did not.
- `ChatSchema` `{ rate }` (messages per VOD second) and `CHAT_SPIKE` 3, `CHAT_BASE_S` 600, `CHAT_LAG_S` 15 in `shared/analysis.ts`. `steps/chat.ts` writes `chat.json` (empty without a reader); the daemon's `chatOfVod` picks Kick or YouTube. A failed read is logged and the job goes on with no chat, except a cancel or a YouTube 429, which stop the job so the step isn't cached empty.
- `discovery/youtube-chat.ts`: counts typed and paid messages (not memberships, gifts or tickers). `discovery/kick.ts` `kickVodChat`: one walk back from the VOD's end, one call at a time, following Kick's cursor. When chat outruns a page (25 in under 10 s), the rest of those 10 s is filled at the page's rate and skipped, so a call covers at least 10 s.
- `moments/chat-spikes.ts` (pure): 10 s windows against the centred 10-min median (at least 1 msg per window), at least 1 msg/s, neighbours merged. The tagger puts `[CHAT ×n]` on the last sentence in the 15 s before a spike (`TAGGER_VERSION` 4, `chat.json` in `TAG_INPUT_FILES`). Merge gives the clip slots left after the clipped moments to the moments just before a spike, strongest first (merge version 3). `discover-system.md`: the legend has `[CHAT ×n]`, and the game-stream rule checks every [CLIPPED] and [CHAT] stretch. The output schema didn't change, so the fixtures stay; the eval was not run.
- On the real Baelz replay: 79 spikes in 4h16 (×3 to ×7.6), about one every 3 min. Only 4 merge slots go to them, but the tags are dense; tune `CHAT_SPIKE` on the first GTA VODs. YouTube's replay may be "Top chat" only (1.4 msg/s for a Hololive stream is low): the rate still rises and falls with chat.
- On a real Kick GTA VOD (adinross, 1h27, chat at 12–17 msg/s): 16.5 min to read (one call per 10 s, ~1.6 s each), and **no spikes**. The first run read a full page by `created_at`, which has whole seconds only, so a busy chat could never read above ~2× its median. Each page now spans to the next cursor (µs precise), and a fixture test pins that. The rerun still found no spike: busy chats may never reach 3× (slow mode caps them), or a single 25-message sample per 10 s is too noisy. A third run, saving the rate to look at its ratios, was stopped by Claude Code for low memory. Open: look at that VOD's ratio spread before trusting Kick spikes. A lower `CHAT_SPIKE` for busy chats is the likely fix.
- `isYouTube` moved to `discovery/youtube.ts` (a regex, so a local file path doesn't throw). Queue: `chat` sits in Understand; its usual cost is 300 s per source hour.
- Not checked yet: `pnpm snip inspect` on a real GTA Twitch job with chat (the plan's verification), and `pnpm eval` on the gaming entries. A cancel during a long chat walk (Kick ~16 min, Twitch a few) only takes effect once the walk ends: `http` gets no abort signal.

**15a. GTA only, and game content is never a failure (2026-11-16).** `FocusGame.only` (default false; Settings › Automation › "Only this game"): discovery drops streams that aren't focus streams before ordering, in `daemon/discovery.ts` `withFocus`. It is ignored while no focus game is set, so an empty focus game never empties the queue. A Twitch name Twitch doesn't know still raises its alert, and with `only` on nothing but title-word matches is queued.
- `judge-system.md` and `review-system.md` say in-game violence, gore and story spoilers are normal content, never a failure. The output schemas didn't change, so the fixtures stay. The eval was not run (a one-line, permissive gate change; about 2 h per VOD).
- `discovery.test.ts` was over 300 lines: its setup moved to `discovery-test-kit.ts` and the order and focus tests to `discovery-order.test.ts`.
- Installer: version 1.7.2 (from 1.7.1, whose bump and sidebar icon colour were never committed); `packages/app/dist-installer/Snipster Setup 1.7.2.exe` built. Not done yet: installing 1.7.2, turning "Only this game" on, and checking Queue shows only GTA VODs.

**Phase 14 paused (2026-11-16).** Only 14a was built. 14b and 14c (Instagram) were deferred by the user on 2026-11-14 (plan: docs/plans/2026-11-12-phase-14-kick-instagram.md).

**14a. Kick as a source (2026-11-12).** A `kick.com/<slug>` source is checked like Twitch, with `core/discovery/kick.ts` reading Kick's unofficial website API (`kick.com/api/v2/channels/<slug>`, `/videos`, `/clips`). Each answer is checked with Zod. No login or Kick app is needed. Plain `fetch` was not blocked by Cloudflare (tested live).
- Kick's official OAuth API is not used: the VOD list's `is_live` already skips the stream still recording, so there are no Kick credentials and no Settings UI.
- Clips: `vod_starts_at` is always 0, so a clip's offset is `created_at` − VOD `start_time` − `duration`. The step reads clips newest first, back to the VOD's start (at most 25 pages of 20), and matches them by `livestream_id`. A VOD that is gone from the recent list gets no clips. Live check on an xQc VOD: 86 clips, all inside the VOD. `clipsStep` now gives the VOD link to the daemon's reader, which picks Kick or Twitch.
- Focus game: Kick clips carry Kick category ids, not Twitch ids, so Kick VODs match the focus game by title words only.
- Download: yt-dlp `kick:vod` needs no change (1080p60 on a live VOD). A failed Kick download raises "Kick download failed … retry in a day or two": `runYtDlp` has already tried the newest build by then.
- App: a Kick icon and `kick.com/<slug>` labels in Sources and Queue. Twitch and Kick channel links now open from Sources: `main/external.ts` did not allow them, so a click threw and nothing opened (a bug since Phase 7 for Twitch).
- `daemon/discovery.ts` was at 298 lines: reading a source (logins, videos, followers per platform) moved to `daemon/source-videos.ts`, and the tick stays.
- Not checked yet: one real Kick VOD through a whole job (`pnpm snip inspect`).

**Phase 13 closed (2026-11-12).** 13m (the B&W freeze A/B test) was skipped by the user. Phase 14 starts.

**13l. Installer 1.7.0 (2026-11-12).** Version 1.7.0; `pnpm check` green; `packages/app/dist-installer/Snipster Setup 1.7.0.exe` built. `Snipster Setup 1.6.0.exe` stays next to it as the fallback. Not done yet: installing it over 1.5.0 (Nov 17–18), and the Nov 19 checklist, which now also checks the pans and zooms on the first GTA action Shorts in Review and that the output is 60 fps.

**13k. Caption pop on action Shorts (2026-11-12).** When `edl.action` is true, `render/captions.ts` writes caption text in uppercase, and the spoken word gets `\fscx90\fscy90\t(0,110,\fscx108\fscy108)` with the yellow. Each spoken word is its own ASS event, so every word pops. Talking Shorts keep the clean style. The font stays Montserrat ExtraBold. Render version 24. Not checked yet: how the pop looks on a real GTA action Short in Review (launch day, with 1.7.0).

**13j. Animated punch-in on game beats (2026-11-12).** Action Shorts drop the alternating 1.0 ↔ 1.1 zoom in `compile.ts`; their game panel pushes in to 1.12× on beats instead (openshorts' `punch_in.py`). ADR-0004 has a note: code places these zooms, not Claude.
- `edl/beats.ts` `punchIns` (pure): beats are the Short's game sounds (explosion, crash, siren), else the sentences whose `signals.json` loudness is at or above median + 0.6 × (peak − median). Only beats that land on a game panel count, strongest first, at least 18 s apart. Each stream piece gets `Piece.punch`, the beats in its own time; a push that starts near a piece's end carries into the next piece.
- The plan said "ebur128 peaks"; only per-sentence loudness is kept (`signals.json`), so beats land on the start of a loud sentence. openshorts notes that the spoken word is a better beat than the loudest syllable anyway.
- `render/graph.ts`: a smoothstep curve (0.25 s rise, 1.3 s hold, 0.55 s fall) is applied as `scale=w='…':h='…':eval=frame`, then a centre crop back to the box size. On ffmpeg 8.1, crop doesn't recompute its default centre when the frame grows, so x and y are written out. It comes after the pan crop, so the push centres on the moving box.
- `RenderEdl.action` (default false) is set from `frame.gameFirst`; 13k reads it. The render step reads `signals.json`. Render version 23. `loadFrame` and `compileFramed` moved to `steps/framed.ts` (shorts.ts was over 300 lines); `median` moved to `analysis/mean.ts`.
- Not checked yet: how the pushes look on a real GTA action Short in Review (launch day, with 1.7.0).

**13i. Crop follows the action (2026-11-12).** ADR-0010: Claude names the region, code tracks the motion inside it.
- `framing/motion.ts` (pure): it sums each column's frame diff above 16 grey levels, so a still HUD doesn't count, and masks the cam crop plus 20%. The crop-wide window with the most motion is the target, over ±0.5 s of diffs. The crop leaves its base (the director's action x, else the panel centre) only for 10% more motion.
- `framing/tripod.ts` (pure), openshorts' SmoothedCameraman: a deadzone of 0.25 × crop width; a pan of 0.05 frame widths/s, or 0.25 when the target is more than half a crop away; a jump must show up in 3 samples in a row. The tripod runs over each stretch of pieces with the same input, shot and crop width, and snaps at the start of each stretch. `panKeys` keeps only the points where the speed changes.
- `steps/motion.ts` `followAction` runs at render time, for action (game-first) Shorts only. One ffmpeg decode per stream piece makes 320 px grey frames at 10 fps in a temp file. The result is cached in `shorts/NN.motion.json`, keyed by the pieces.
- `Piece.pan` holds `{clipT, x}[]` keys. `render/graph.ts` builds a quoted, piecewise-linear crop `x` expression in piece time, and zooms each key's box. Render version 22.
- Scope: action Shorts only. The plan's scope line said all stream content panels, but its verification says the talking Short stays the same; this follows the verification.
- Speeds and thresholds are set by hand. Tune them on the first GTA Shorts. Not checked yet: a real GTA action Short in Review (launch day, with 1.7.0).

**13h. Twitch-clip slots in merge (2026-11-12).** `mergeCandidates` takes the VOD's clips. `CLIPPED_SLOTS = 5` of `KEEP = 16` go first to the merged moments with the most views from overlapping hot clips (at or above the median views, the tagger's rule, now `hotClips` in `moments/tagged-transcript.ts`). The rest are filled by score as before. The tournament still decides. The merge step reads `clips.json` (version 2), so merge re-runs on existing jobs; discover doesn't. YouTube sources have no clips, so nothing changes for them.

**13g. 60 fps and up to 1440p sources (2026-11-12).** One rule, `outputFps` in `shared/analysis.ts` (50 fps or more → 60, else 30), replaces the four `FPS = 30` constants. The probe's fps reaches compile through `Frame.fps`; tighten takes a `TightenOptions` object (keepPauses, events, fps). The output rate is saved on the RenderEdl as `fps` (default 30, so EDLs saved earlier still parse and post), and `render/graph.ts` uses it. The VFR re-encode in fetch and fetch-video keeps 60 for a 60 fps source. yt-dlp caps are now `height<=1440` (sections and full mode). Render version 21; fetch-video's format param changed, so a re-run of an older link job downloads its sections again. Not checked yet: a real 60 fps render (launch day, with 1.7.0).

**13f. Installer (2026-11-10).** Version 1.6.0; `pnpm check` green; `packages/app/dist-installer/Snipster Setup 1.6.0.exe` built. Not done yet: installing it over 1.5.0, and the Nov 19 checklist (focus game, nightly limit 2, `pnpm snip focus-streams`, `pnpm snip inspect` on the first GTA jobs).

**13e. Game-first framing for action Shorts (2026-11-10).**
- `isAction` (`core/edl/action.ts`): a Short is action when game sounds (explosion, crash, siren) and speechless stretches over 1 s, counted once where they overlap, cover at least 25% of its pieces. The 25% is set by hand; tune it on the first GTA Shorts.
- Action Shorts are game-first, but only when a director model is set, because the taller panel shows less of the game's width and needs the crop to follow the action. The layout is still `stream`, now with a 1080×1344 game panel over a 1080×576 cam strip and captions at the 1344 seam. `render/graph.ts` gets the top panel's height from the game crop, rounded to 16 px, instead of the fixed 1152.
- The director is also asked on the first pass for action Shorts, with the new prompt `framing-action.md` ("this is an action Short: name where the action is"). When asked only about the action (`actionOnly`), the content crop moves to its action x and the scan's cam (or the avatar box) stays. Its cam answer is used only for no-cam Shorts and flagged Shorts. This costs one Claude image call per action Short, cached in `shorts/NN.framing.json`. The output schema didn't change, so the fixtures stay the same. The framing director isn't covered by the eval.
- Render version 20.
- Not checked yet: rendering one action Short and one talking Short from the same GTA job and comparing them in Review (needs a GTA VOD and the rebuilt daemon; launch day, 13f).

**13d. Gaming guidance in the discovery prompt (2026-11-10).**
- `discover-system.md` has a "Game streams" block for all lenses and both niches. It lists the good game moments (escalating chaos, fails, cops and NPCs, glitches and physics, rage, a first look). It says to start the range on the cause (the sentence before the scream, or a `just before` sentence), and to check every [CLIPPED] stretch.
- The legend now lists the 13c tags `[CRASH …]`, `[SIREN …]` and the `just before` suffix. The output schema didn't change, so the fixtures stay as they are. The prompt text is part of discover's cache key, so discover re-runs by itself.
- Eval (`caseoh-stream` only, report `eval/reports/2026-11-10T0929.md`): 6 Shorts, of which 2 match earlier ratings: 75% (2) all and top 3, against 88% (4) on 2026-10-04. The safety gate agrees on both (100%, up from 50%). Too few rated to call a drop; the 4 new Shorts and 16 raw moments wait for `pnpm eval judge`. This VOD is not GTA and has no clips data, so the new guidance barely applies; the launch-day jobs are the real check (13f). `xqc-gta-react` was skipped: it has no baseline, and the cleared eval cache means each VOD is downloaded whole and fully re-processed (the eval's previews need `source.mp4`), about 2 h each.
- The user rated the new Shorts: all good.
- Noted for later (user, from the eval review): the punch-in alternates zoom every few seconds (`edl/compile.ts:106-110`, `render/graph.ts` `zoomed`), which works. On the facecam panel, though, the zoomed-out piece (zoom 1) shows a sliver of the screen around the cam. Fix: tighten the unzoomed cam crop to the cam box, or punch in on the cam panel only. Minor; not fixed. `kaicenat-short-stream`, named in the plan, is no longer in `eval/set.json`. The only scored gaming baseline is `caseoh-stream` on 2026-10-04 (88% of rated Shorts, top 3 100%).

**13c. Game sounds, and keeping the cause before the reaction (2026-11-10).**
- The worker's audio events add `siren` (Siren, Police car, Emergency vehicle) and `crash` (Smash/crash, Skidding, Tire squeal, Shatter, Glass); audio-events version 3. The first worker test checks every class name against the AST model's labels (config only; skipped where the ML group isn't installed).
- `GAME_EVENTS` (explosion, crash, siren) and `GAME_EVENT_LEAD_S = 3` live in `shared/analysis.ts`.
- Tagger: a game sound that doesn't start inside a sentence and ends up to 3 s before the next one is tagged on that next sentence as `[CRASH 1.2s just before]`. Laughter and other sounds still go on the sentence they follow. Covered by the 13a `TAGGER_VERSION` 3 bump.
- Compile (`edl/tighten.ts`, code only, ADR-0004 holds): a range's cut starts on a game sound ending up to 3 s before its first word (lead at most 3 s, never into the previous word). A pause holding a game sound is kept up to the sound's end, then jump-cut as usual. Render version 19, with `audio_events.json` as an input.
- Not checked yet: crash and siren events on a real GTA VOD, and a Short that starts on the crash (needs the rebuilt daemon).

**13b. GTA first in discovery, plus the launch-day lookup (2026-11-09).**
- Setting `autonomy.focusGame` `{ twitchName, titleWords }` (empty: off), in Settings › Automation › Focus game. Title words are split on commas and tidied on save.
- `isFocus` (`core/discovery/focus.ts`): a title has one of the words (whole words, any case, so "gta vi" doesn't match "gta vice city"), or at least 30% of the VOD's clips are of the focus game. YouTube sources go by title only.
- `orderFound` puts focus streams before all others; the one-per-creator rotation runs within each group.
- Discovery looks up the game id once per check (`games?name=`, exact name; an alert when Twitch doesn't know it) and reads `vodClips` only for found Twitch VODs while a game is set.
- `pnpm snip focus-streams`: English streams live in the focus game (`streams?game_id=&language=en&first=50`), minus existing sources, with viewers, followers and channel link.
- Not checked yet: the real `games?name=Grand Theft Auto VI` name, and the command against live Twitch (launch day, 13f).

**13a. Twitch clips as a moment signal (2026-11-09).**
- `vodClips` (`core/discovery/twitch.ts`) reads the VOD (`videos?id=`), then the broadcaster's clips made during it (`clips?broadcaster_id=&started_at=&ended_at=&first=100`, at most 5 pages). It keeps the clips of this VOD that have a `vod_offset`. The field names were checked against the Helix docs: `video_id` is `""` (not null) for a clip without a VOD.
- A new `clips` step (after audio-events) writes `clips.json`. The daemon injects the Helix call (`job-runtime.ts`, `twitchAuth` from `discovery.ts`). YouTube, local files, the CLI and the eval get `[]`.
- The tagger adds `[CLIPPED ×n, 52K views]` to each sentence a clip overlaps. Only clips at or above the VOD's median views count. `TAGGER_VERSION` 3 re-runs discover, rank, design and review on jobs that run again.
- The legends in `discover-system.md` and `design-system.md` explain the tag. The output schema didn't change, so the fixtures stay as they are. The eval is not run yet: 13d runs it on the gaming entries after its prompt change.
- Not checked yet: one real Twitch VOD through `pnpm snip inspect` (needs the rebuilt daemon).

Phase 12 – standalone Windows app (plan: docs/plans/2026-10-04-phase-12-windows-app.md). Done (2026-10-04): installed on the user's PC and running. Every planned phase is done; what's next is the plan's future list (product-plan) and selling, when the user decides.

**One app at a time (2026-11-01).** Opening Snipster while it ran (Start menu, taskbar, desktop shortcut) started a second app with its own window and tray icon. The app now takes Electron's single-instance lock (`app/src/main/index.ts`): a second start quits and brings up the running window, even when it is hidden in the tray or minimized. The `--daemon` sign-in start takes no lock, so it never shows the window or stops the app from opening.

**Doubled downloads: a resumed download that started over is caught (2026-10-31).** HasanAbi's 7.4 h VOD (job 105e5d4f1768) failed fetch-video with a Zod error on `format.duration`. Its audio was 12.7 h: the first fetch-audio was cancelled after 5.3 h, and on resume yt-dlp lost its `.ytdl` fragment record, started from fragment 0 and appended the whole VOD to the `.part`. Shorts designed past 7.4 h asked for video that doesn't exist, and yt-dlp saved an empty mp4. `download()` (`core/src/steps/fetch.ts`) now prints yt-dlp's duration; a file more than 60 s longer is deleted and downloaded once more. This covers fetch and fetch-audio. That job's cached audio is still doubled: add the video again to redo it.

**Single-letter captions: transcribe as English (2026-10-27).** 4 of 69 jobs (all English streams: Bijou's FNaF, Gigi's 3D live, two more) came out as `ja` or `zh` from the language vote, and WhisperX aligns those per character: 34 500 one-letter "words", captions the review dropped as unreadable. The vote had been fixed twice (transcribe versions 2 and 3) and still failed. Every source is an English stream for English channels, so the worker now always transcribes as English (`worker/asr.py`, `LANGUAGE`; transcribe version 4) and the detection code is gone. A chunk saved by an interrupted run in another language is transcribed again. The 4 jobs' audio was already freed: add those videos again to redo them. A non-English source would need a per-source language setting.

**Self-healing framing, part 2: steady framing, framing director, heal loop, learned cam boxes (2026-10-27).** Plan: docs/plans/2026-10-27-self-healing-framing.md (parts A–E; F, the director on every avatar Short, is left for later).
- **Steady framing (A, render version 18):**
  - `edl/steady.ts` runs after the per-piece framing. A blurred full-frame piece in a Short that has a cam takes the nearest stream piece's framing, same shot first. Other layouts in a shot that has a stream piece become stream. A layout run under 3 s takes its longer neighbour's framing.
  - The cam panel is centred on the face, clamped inside a saved box. The face position is one median over the whole Short, so the cam no longer jitters or sits to one side.
  - Measured read-only on the 365 Shorts on disk:
    - layout switches went from 190 to 26;
    - blurred full-frame seconds in stream Shorts went from 454 to 0;
    - Shorts with 3 or more switches went from 24 to 0.
- **Framing director (B, ADR-0004 amendment):**
  - Claude gets one source frame per scene (at most 6), under a labelled A–P × 1–9 grid with the current crops drawn on it. It names cell ranges for the cam or avatar and for the action; code builds the crops.
  - The answer is saved in `shorts/NN.framing.json`.
  - It runs when a boxless source's Short would be at least half blurred full frame, and on any framing feedback. It uses the review's model.
- **Heal loop (C):**
  - The review has a `reframe` verdict that asks the director again with the review's issues. It runs up to 3 rounds (review version 2).
  - `drop` is now only for black or frozen screens, or a speaker never on screen.
  - The judge (version 2) sends a held Short's failures back to the reviewer once. If the Short was rendered anew, it is judged again, and `healed: true` is set when it then passes. A heal never drops a Short; the cap is applied after healing.
- **Fix & recheck (D):** `POST /clips/:jobId/:nn/heal` heals a held, undecided Short whose video is still on disk, in the background (`daemon/heal.ts`, one run per Short). The Review screen's hold panel has the button, which shows "Fixing…" while it runs. An error raises an alert.
- **Learned cam boxes (E):** when a job of a source without a cam box finishes, the cam area the director named longest in its cleared Shorts is saved as the source's box, with `avatar: true`, and an alert says so. A drawn box is never replaced.
- **Stats:** a "Held, then fixed by the editor" group (`StatsRow.healed`).
- **Not done:**
  - `pnpm eval` for the review prompt change was not run, because it calls the real Claude.
  - The real-data checks (re-render 3 held jobs, the director on a boxless VTuber job, Fix & recheck on the 34 framing holds) need the rebuilt app and daemon.
  - The single-letter caption bug (5 drops) is separate and comes next.

**Self-healing framing, part 1: only held Shorts need you; gate vs your call (2026-10-27).** Plan: docs/plans/2026-10-27-self-healing-framing.md (parts G and H; A–E, the framing work, follow).
- **Why:**
  - Over 68 jobs, framing caused 34 of the 57 holds with real failures and 32 of the 37 review drops.
  - 47 more "holds" had no failure at all: they were over the 4-posts-per-video cap.
  - To review also listed cleared Shorts waiting for a slot, which the user approves either way.
- **Gate:** `gateOf(judge)` (shared/judge.ts) returns `cleared`, `extra` (a hold without failures, i.e. over the cap), `held`, or null (not judged). It reads the `judged.json` files already on disk, so no migration is needed. `Clip.verdict` became `Clip.gate`.
- **Auto-approve:**
  - The poster posts `cleared` and `extra` Shorts without a decision.
  - `extra` Shorts are queued after every other Short.
  - To review lists only `held` or unjudged Shorts. Cleared ones waiting for a slot are under Approved ("Waiting for a slot").
  - "Approve all cleared" is gone.
  - Cleanup counts cleared Shorts as decided, so a source is freed once its held Shorts are decided.
- **Stats › "Safety check vs your call":** average view % and views (final stats only) for each of these groups:
  - cleared;
  - over the cap;
  - held that you approved, also split by the kind of failure.

  A group with fewer than 10 Shorts shows "too few yet". The Shorts table notes "held for …".
- **Known:**
  - Shorts you reject never post, so a wrong reject can't be measured.
  - The ~47 old cap holds enter the posting queue (last) once the daemon runs this build.

**Diarize in chunks (2026-10-27).** A 16.6 h Twitch VOD (2908458819) never finished diarize: it timed out at 3 h twice, and the third run went the same way. The worker held 10 GB on a 16 GB PC, so it paged instead of running. Diarize now works like transcribe and reads the WAV in equal chunks of at most 2 h. With several chunks, each speaker label names its chunk (`SPEAKER_00_P2`), because pyannote numbers speakers anew in every chunk. Streams up to 2 h give the same output as before.

**Pause clipping (2026-10-26).** The Queue header has Pause clipping / Resume clipping. It saves `clippingPaused` in settings, so a pause survives a restart. While it's on, the runner picks no job. Pausing aborts the running job with `step-aside` (as Start now does), so it goes back to queued and resumes from its cached steps. The step that was running starts over, except transcribe, which keeps its finished 30-minute chunks. Resuming wakes the runner. The Settings form keeps the current value when it saves, as it does for the other switches. Also found: the YouTube channel logins expire every 7 days (Oct 3, 10, 18), which matches a Google OAuth app left in "Testing". The fix is to publish the app in Google Cloud.

**Creator ranking, automatic style rollback, 19 more sources (2026-10-22).** Plan: docs/plans/2026-10-22-creator-ranking-and-auto-rollback.md.
- **Why:** with 1 stream a night per channel, discovery took whoever streamed last. 22 of 46 sources had never been clipped, while Kai Cenat (3.8k average views) and Mori Calliope (7.9k) did far better than CaseOh (600) or Sinder (400).
- **Ranking:** `orderFound` (`core/discovery/order.ts`) orders the found streams as follows:
  - each creator's newest stream before anyone's second;
  - then creators never clipped, by followers (Twitch `channels/followers` total, YouTube `subscriberCount`, 1 unit; looked up only for them);
  - then clipped creators by the average latest views of their Shorts (≥ 3 with numbers);
  - creators whose numbers aren't in yet get the median of the others.
- **Rollback:** each learner run judges the niche's newest learned version once it has 10 Shorts with final stats. If its average view % is below the version it replaced, it switches back and raises an alert. Either way it's marked `judged` (migration 8), so a version picked by hand later is never overridden. `statsRows`/`versionSummaries` moved to `learn-data.ts`, so Stats and the learner read the same numbers.
- **Found on the way:**
  - The streamers channel had been switched back to the checked-in profile on the Stats screen, so its learned version (2026-10-18) was never used. It's active again.
  - No Short made with a learned style has final stats yet; the first arrive around 2026-10-31.
- **Sources added through the API:**
  - Twitch, checked for English 1 h+ VODs in 14 days:
    - Tyler1, penguinz0, Ludwig, Pokimane, YourRAGE, Agent00, Lacy, PlaqueBoyMax, JasonTheWeen;
    - Sodapoppin, TimTheTatman, NICKMERCS, Lirik;
    - VTubers: Shylily, Vei, CodeMiko, Silvervale, Saruei, Michi Mochievee.
  - No cam boxes yet.
  - Left out:
    - Shroud and TenZ (their moments are silent aim plays, which the transcript can't see; TenZ co-streams VCT);
    - Tfue, Mizkif, Tarik and Filian (no VODs in 14 days).
- **Known:**
  - Ranking is greedy after one try per creator (`ponytail:` note in order.ts).
  - Rollback has no margin.
  - The style learner still mixes up the creator with the edit.
  - `product-plan.md` §6 says rejects feed learning; they don't.

**A shared job folder isn't freed under a running job; Drive alert opens Accounts (2026-10-20).** Two jobs of one link (a VOD added to both "Other" sources) share a folder (`jobIdFor(url)`). Rejecting the first job's last Short freed it while the second was in fetch-video, which then failed with "No such file: video/info.json". Cleanup (`folderInUse`, `daemon/src/cleanup.ts`) and the Queue's "Free space" now skip a folder another pending, running or waiting job uses. Known gap: both jobs also write the same `shorts/`. The `drive` alert ("Google Drive's login expired") had no look, so it showed no button; it now opens Settings › Accounts.

**A YouTube 429 waits instead of failing (2026-10-20).** yt-dlp's "HTTP Error 429: Too Many Requests" (YouTube blocking this address for a while) ran two yt-dlp updates and two more downloads, each hitting YouTube again, then failed the job. `runYtDlp` now throws `RateLimitError` at once; `runSteps` treats it like a Claude usage limit (`waiting_for_quota`), so the job goes back in the queue after 30 min and resumes from the step that hit it. The job card shows the waiting step's reason rather than always "Claude usage limit". Fewer page reads too: fetch-video read the YouTube page once per section (3 at a time), so a job with 8 Shorts read it 10+ times in minutes. It now reads it once (`--dump-single-json` to `video/info.json`) and each section downloads with `--load-info-json` (checked on a Twitch VOD; YouTube had this address blocked during the check). If 429s still come often, next is downloading with a spare account's cookies.

**Start now; yt-dlp survives a dropped connection (2026-10-20).** A queued card has Start now (`POST /jobs/:id/start`, runner `startNow`): the job becomes one you started (so a found job ignores the nightly window) and runs next. A running job makes way: its signal aborts with the reason `step-aside`, so it goes back to pending (not cancelled) and resumes from its cached steps after. Still one job at a time (two Whisper models don't fit the GPU). The pick lives in memory; after a restart the job is just one you started. A Twitch fetch-video failed at once on "Connection to usher.ttvnw.net timed out": `HOPELESS` matched any "timed out", meant for our own process timeout. It now matches only "timed out after"; a lost connection (`NETWORK` in ytdlp.ts) waits 30 s, 2 min, 5 min and tries again, with no yt-dlp update. The Gigi Murin 3D birthday live (62 min, 30 min of J-pop songs first) still voted "ja" 5 of 10 windows, so the English stream was transcribed as Japanese and finished with no Shorts: the vote's ten windows now span the whole stream, not the first chunk (transcribe step version 3). A finished job with no Shorts shows why and a Retry on its Finished row (the reason sat on the job card, which finished jobs never get); `POST /jobs/:id/retry` takes such a job (never one with Shorts: your decisions belong to them), and `retryNow` clears `freed_at`, since freed files are downloaded again.

**Cancel a job; transcribe resumes (2026-10-18).** A 5.6 h VOD held the queue for 8 hours: twice the daemon was killed from outside (no trace in its log) and transcribe started again from 0% (at 50% and 75%). Plan: docs/plans/2026-10-18-cancel-and-resume.md. The Queue card has Cancel for queued, running and waiting jobs (`POST /jobs/:id/cancel`): the runner aborts the job's AbortSignal, `runProcess` kills the process tree, and the job ends failed with a `cancel` pseudo-step ("You cancelled this job."), no alert, never requeued after a restart; Retry clears it. The worker saves each finished 30-minute transcribe chunk in `asr-parts/` (named after the WAV's size and mtime) and skips it on the next run. Transcribe's time limit is 12 h (other worker steps 3 h). Transcribe now detects the language by a vote over ten 30 s windows across the first chunk: WhisperX only listens to the first 30 s, and a stream's intro music came out as Japanese, so every word was aligned as Japanese, 72% of sentences were low-confidence and merge dropped all 69 candidates (the job finished with no Shorts). Transcribe's step version is 2, so no cached transcript from the old detection is reused. A finished job with nothing to review now says why on its Queue card (`JobLog.noShorts`, daemon/src/no-shorts.ts): merge keeps `checks` (moments found, and how many each check dropped) in merged.json, or every Short's error if all were dropped later.

**Marketing samples via Drive (2026-10-12).** First step of selling (docs/plans/clipper-plan.md): clip a prospect's streams without posting them. Plan: docs/plans/2026-10-11-marketing-drive-samples.md. A source has a "Post to YouTube" switch (`sources.post`, migration 6); the poster's gate skips Shorts from sources with it off. Google Drive is connected in Settings › Accounts (`drive.file` scope, secret `drive`). Every 5 minutes the `drive` loop (`daemon/src/delivery.ts`) uploads Shorts you approved from those sources to `Snipster/<source name>/`, shared as "anyone with the link", and records them in `drive_uploads` (migration 7). A failed upload is tried again next round; after 5 it stops and raises an alert, and an expired Drive login raises one "reconnect" alert. Finished jobs on the Queue list their links ("Short 1 – link [Copy]"); Approved shows "On Drive". Drive delivery is temporary: the plan's "Removing Drive later" lists every file and line to remove. Released as v1.1.0.

**Cancelled posts can be rescheduled (2026-10-07).** A post cancelled while stuck in rate-limit retries had no way back: `POST /posts/:id/retry` took only failed posts and the row showed only Cancel. Retry now accepts cancelled posts too (the Posts row shows "Reschedule"). A post whose slot had passed also sat as "Scheduled" with no free slot: the plan fills only 2 days and every slot in them was taken, so `respaceMissed` now looks 7 days ahead (`MISSED_DAYS`). `poster.test.ts` was over 300 lines and is split into `poster.test.ts`, `poster-midrun.test.ts` and the shared `poster-world.ts`. Released as v1.0.1.

**Cut-off video section caught (2026-10-05).** A Dokibird job failed render on every retry ("No downloaded video covers 16430.0–19246.4 s"): yt-dlp asked for 51 min of one section, saved 30 min and still exited OK, and fetch-video kept it (it is cached, so Retry only reran render). fetch-video now fails a section more than 2 × the margin shorter than asked, so the step fails and Retry downloads again. `pnpm snip inspect <job id | title words>` prints a job's state for debugging: the job log without progress lines, its video files, each Short's source span and which file covers it (or MISSING), and the cached steps that Retry skips.

**Stuck transcribe fixed (2026-10-05).** A 9.4 h stream sat in transcribe for hours. Causes: (1) two daemons ran at once (the daemon.json health check raced, and the second one's `recover()` reran the first one's job), so two Whisper models shared the 6 GB GPU, spilled into system memory and slowed ~30×; (2) the 3 h timeout killed only `uv`, leaving the Python worker holding the GPU for hours. Fixes: the daemon owns the named pipe `\\.\pipe\snipster-daemon` (one per PC, freed when the process ends) and stops orphaned `snipster-worker.exe` at start; `runProcess` kills the whole process tree on Windows; the tray has "Quit completely" (daemon tree, workers, app). A clean run of the same stream took 33 min.

**Every screen rebuilt from the mockup (2026-10-04).** The user saw no difference after the shell alone, so all screens were rebuilt in one go instead of parts 11b–11e.
1. **Look and kit:** the mockup's tokens (dark and light) in `styles.css`, Windows' own fonts, and `components/` (buttons, badges, switch, segmented, stepper, bars, overlays, confirm, toasts with Undo, empty/error/loading states, icons). The window has no menu bar, a dark background while loading, and a 1000×640 minimum.
2. **Shell:** sidebar (Library, Setup; review count, running jobs; posting status, system checks, shortcuts, alerts bell), alerts drawer linking each alert to the screen (and Settings section) that fixes it, Ctrl+V opens "Clip a stream", keys 1–5 and ?.
3. **Home:** Needs you (Shorts to review, reconnect, publish in Studio, failed job), Queue / Next post / Stats tiles, autonomous mode card.
4. **Review:** player with seek bar, verdict and reasons, moment time and stream title, "If approved, posts …" (the poster's free-slot rule, computed in the app), Approve/Reject/Undo/Open folder, Approve all cleared, filmstrip, grid, Approved/Rejected lists with Restore, "Review done", keys A R U O ←/→ J/K Space Enter. To review = no decision and not scheduled; a Short the safety check let through counts as approved.
5. **Queue:** cards with the five phases (Fetch, Understand, Find moments, Edit, Check) over the real steps, the running step, log, all steps, Retry; Finished list with Free space.
6. **Posts:** week strip, posts by day, paused banner (links to Settings), Open in Studio, Cancel, Retry now.
7. **Stats:** next learning round, Watched-per-Short chart by style version, versions with notes and Use this version, sortable table.
8. **Sources:** searchable table with niche filter, Allowed switches, one-off links, edit drawer with the cam box drawn on a real frame.
9. **Settings:** one page with a section menu (Posting, Automation, Claude models, Output, Accounts, System checks, App), save bar and Ctrl+S; the posting switch, autonomous mode, accounts and theme apply at once. Twitch secrets are never shown: "Saved" with Replace.
10. **Daemon:** `/clips` adds niche, moment start and stream title; the job log adds the stream title; `POST /posts/:id/retry` schedules a failed post again; `changed: settings` events. API tests split into `api-test-kit.ts` and `api-jobs.test.ts`.
11. **Tests:** phases, needs-you, home subtitle, dates, review (tabs, next slot, text), shortcuts, week strip, chart, alerts, plus API tests (615 in all).
12. **After the user tried it:**
    - **A crash fixed:** effects that returned `scrollIntoView()` / `scrollTo()` (a Promise in this Chromium) made React call it as a cleanup ("destroy is not a function") and blanked the window. Effects now have block bodies.
    - **Errors are visible:** a screen that throws shows its error in place (`ScreenBoundary`) instead of blanking the app, and the window's console errors go to `%LOCALAPPDATA%\Snipsterpp.log`.
    - **Approved / Rejected preview:** click a Short to play it in a dialog (Space plays), with its state, slot, safety check and Undo / Restore.
    - **Posts:** a day card shows only that day's posts; clicking it again shows the week.
    - **Dropdowns** open dark in the dark theme (solid option colors).
    - **Settings › Storage:** delete the videos of Shorts already public on YouTube (thumbnail, edit and stats stay: Review and learning keep working; a deleted video shows a note in the preview), and job folders no job uses (old or deleted runs; never a current job's or `eval`). `GET /storage`, `POST /storage/{published,leftovers}/free`, `Clip.videoDeleted`.
    - **Ops note:** a daemon restart once left an old daemon running next to the new one (both posters ran; no duplicate posts). The restart note now checks that only one is left.
13. **Simplifier and code review (before commit):**
    - **Simpler:** one `useRun` (run, announce, toast) instead of 12 copies, one `fetches` set, one `capital`, one autonomy switch (Home and Settings), the verdict badge as a lookup, `jobLog` via `readJsonIfExists`, the paste check reusing `lib/shortcuts.ts`.
    - **Storage kept the style references:** reference Shorts now live in `jobs/refs/` (`refJobDirOf`), like the eval's folder, and "Delete folders" never touches either. Before this fix the user had already freed the leftovers, which took the cached references with them: rebuilding a style or running the benchmark downloads them again (slowly, for the bot check). The profiles in `styles/` and the learned versions were not affected.
    - **Retry now:** a video YouTube rejected is uploaded anew under a new `ref` (the old one can't be adopted); a post whose uploads failed keeps one attempt counted, so the poster first searches for a lost upload.
    - **Undo really takes back:** clearing or rejecting a Short drops its post if it isn't uploaded yet (`deletePost`), so it never goes up and is back in To review; Undo/Restore are offered only until upload. Each toast's Undo takes back its own action, and the history changes only once the daemon did.
    - **Smaller:** a dialog focuses its default button once (not on every re-render); Esc closes only the top dialog; held keys and Enter on a focused button don't decide Shorts; posting times keep their order while edited (sorted on save, a cleared field ignored); a half-written `merged.json` or `metadata.json` no longer breaks `/clips`; play errors are caught; disconnecting refreshes the card; app.log can't crash the main process and stops at 1 MB; an error boundary around the whole app; the Storage choice is validated in main and post ids are encoded; `metadata` counts in the Understand phase (it runs after the transcript).
    - **Left as is:** each finished job in the Queue fetches its log for the title (a few requests; fine at this size).
14. **After the commit (2026-10-04):**
    - **Schedule and upload everything now** (Settings › Posting, `posting.uploadEarly`, on for the user): every approved or cleared Short gets its slot up to 14 days out (`planPosts` `days`) and uploads at once, private until its slot, so nothing waits on this PC. YouTube's per-channel daily limit still applies: the poster pauses that channel a day and carries on. Once uploaded, a Short is cancelled in Studio only.
    - **Queue:** a failed step from an earlier attempt (a job retried after Phase 9 keeps its old full-video `fetch` failure) no longer shows as failed while the job runs again.
    - **Ops note:** stop the daemon together with its child processes (ffmpeg, yt-dlp). An orphaned yt-dlp holding a download's files is the likely cause of a fetch failing with "file is being used by another process".

**Phase 10 built (2026-10-04), test-first.**
1. **Eval and app jobs no longer share a folder.**
   - The eval keeps its jobs in `jobs/eval/<id>` (`evalJobDirOf`); the judge page reads from there.
   - The 3 eval-only folders (CaseOh, Baelz, Calli) were moved there. All their steps stay cached, which was checked without running any.
   - xQc's folder stays with the app job, so the eval makes its own the next time it runs.
   - **Simpler than the plan:** separate folders instead of a mode passed to every video reader.
2. **YouTube feed fallback.**
   - When a channel's RSS feed fails, its uploads playlist is read instead (`playlistItems`, 1 unit), then `videos.list`.
   - Sources that can't be read are named in one alert per check, not one alert each.
3. **An expired Claude login waits.**
   - `claude-cli.ts` turns a 401, "please run /login", "OAuth token has expired" or "invalid API key" into an `AuthError`, whose message starts with "Claude Code is not logged in".
   - The job waits and retries every 30 min like the usage limit.
   - The alert says to run `claude` and log in. The fixture is `fixtures/llm/stream/auth-expired.jsonl`, hand-written in the 401 shape.
4. **yt-dlp stays current (`core/src/ytdlp.ts`), one helper for every download.**
   - YouTube's bot check gets the mobile web client.
   - Any other failure runs `yt-dlp -U` and tries again; if that still fails, it moves to the nightly build (`--update-to nightly`) and tries once more.
   - Only one update runs at a time, since the sections download in parallel.
   - The daemon also runs `yt-dlp -U` at start and every 24 h.
5. **Retry runs now.** Retry makes a failed job a manual one (`retryNow`), so a found stream doesn't wait for the night window.
6. **No 48 kHz wav for links.**
   - A link's audio step writes only `audio.wav` (16 kHz). Signals and render read `source-audio.m4a` directly, resampled to 48 kHz stereo and denoised when `audio.json` says so.
   - **Measured:** the m4a read at a time matches the old wav exactly (0.0 ms at 4 points on the Twitch and YouTube test streams).
   - Full mode (local files, the eval) keeps its wav, so its cache is unchanged.
   - **Disk per long stream:** about 2.3 GB instead of 5.5 GB.
7. **The failure table (product-plan §11) and its tests:**
   - **yt-dlp breaks:** `ytdlp.test.ts`, which updates and tries again, then the nightly build; `fetch.test.ts`. Deno: `checks.ts` (`deno`) and `checks.test.ts`.
   - **Worker crash or GPU out of memory:** asr.py drops to smaller settings on GPU OOM. Not unit-tested (it needs a GPU); the 16 GB OOM was seen and fixed in Phase 1.
   - **Claude usage limit:** claude-cli "throws QuotaError…"; run-steps "pauses on QuotaError…"; runner retries after 30 min.
   - **Claude output fails the schema:** llm/index "gives up after the repair attempt also fails" and its repair tests.
   - **Invalid EDL intent:** design "asks again when the hook is longer than 3.5 s", "…body repeats the hook"; review "asks again when a fix breaks the edit rules".
   - **Claude auth expired:** claude-cli "throws AuthError…"; run-steps "also waits when Claude Code is logged out…"; summary "asks you to log in…".
   - **Hallucinated transcript text:** merge "drops candidates that … rely on low confidence"; the `[LOW-CONF]` tag.
   - **Wrong person on screen:** speakers "maps a face with low confidence when only one speaker talks…"; the judge.
   - **VFR or A/V drift:** fetch "detects a variable frame rate source"; fetch-video "re-encodes a section with a variable frame rate…"; Phase 9's sync check by sound.
   - **Bad or misleading title:** the judge's rubric (judge tests).
   - **Duplicate posts:** plan "never schedules a Short twice, nor one overlapping a posted one by more than 30%".
   - **YouTube quota or audit:** poster "stops uploading for the day when the quota is used up" and "asks you to publish in Studio when YouTube kept the upload private".
   - **OAuth refresh token expired:** poster "pauses a channel whose Google login expired and asks you to reconnect it"; stats-pull's reconnect alert.
   - **App restart mid-job:** runner "puts a job a stopped daemon left running back in the queue"; jobs "puts jobs that were running … back in the queue after a restart".
   - **Bad style update:** label "labels nothing under the minimum"; learner "does not learn again right after you roll back"; the rollback API.
   - **Unexpected API billing:** claude-cli "removes ANTHROPIC_API_KEY in any case and keeps everything else".
- **The simplifier's review: fixed test-first.**
  - **yt-dlp:** a timeout or a gone video (unavailable, private, members-only) is not retried. The daily check goes back to the stable build, so a nightly build lasts a day at most. A download waits for an update already running. A failed update is logged and the download's own error is kept.
  - **The login check** is narrowed to a 401 or "please run /login", so a stream's own words ("I'm not logged in") can't make a job wait forever.
  - **A link's analysis audio** is laid out on the download's own timestamps (`aresample=async=1:first_pts=0`). If an audio download had a gap, the transcript would still match how Shorts read the sound by timestamp.
  - **Signals and render share one 48 kHz stereo setting** (`TO_48K`); mono sources no longer read 3 LU low.
  - Smaller tidy-ups: comments, the eval's stop message, the judge page's folder helper, the yt-dlp log line.
- **Kept as is, by choice:**
  - the feed fallback's error wrapper (it names why the feed failed);
  - render's audio defaults (the full-mode callers stay short);
  - `AuthError` as its own class (clearer than a `QuotaError` with a prefix).
- **To watch:** the first night on this code (TheBurntPeanut, Jynxzi, Henya, 2026-10-04): the yt-dlp update, the feed fallback, and disk use without the 48 kHz wav.

Phase 9 – speed (plan: docs/plans/2026-10-03-phase-9-speed.md). Done (2026-10-04); the first real job on the new pipeline (Sinder, 4.95 h) took 1 h 14 min with every cut in sync. The eval shows no drop without the face tags (85% vs 79% rated, top 3 93% vs 89%). Phase 8 is done (commit f0fd21b); posting is on, 3 times a day per channel. Next: Phase 10, hardening.

**Phase 9 built (2026-10-04), test-first.**
- **A link's job (sections mode):** fetch-audio → audio → transcribe → diarize → transcript → audio-events → signals → metadata → discover ×3 → merge → rank → design → **fetch-video** → shots → faces → speakers → render → review → judge.
  - Local files and `pnpm eval` keep *full* mode: the whole source.mp4 is listed as one section. Their cache keys are unchanged, so the eval's saved jobs stay valid.
- **fetch-audio:** yt-dlp `ba[ext=m4a][format_id!*=drc]/ba/wa` (Twitch's Audio_Only, YouTube's m4a) → `source-audio.m4a` and `media.json {durationS}`.
  - The audio step reads that file.
  - The Queue gets its time left from `media.json`.
- **Moments come from text and audio only.** The face (`[SMILE]`, `[SURPRISE-FACE]`) and cut (`[FAST-CUTS]`, cut counts) tags are gone from signals (v2), the tagger (v2) and the prompts.
  - Discover takes the duration from the transcript.
  - The cues are listed in the plan's future section.
- **fetch-video:**
  - **Ranges:** each designed Short's window (its sentences ±30; review fixes stay inside it) plus 10 s, merged when closer than 30 s.
  - **Download:** HLS only, 3 at a time. Twitch uses its one stream with sound; YouTube uses its HLS H.264 video plus HLS audio.
  - **Sync:** each section's start is found by cross-correlating its first 20 s of sound (8 kHz, with the file's own zero) with `audio.wav` within ±10 s of the asked time. This uses a hand-written FFT in TS of about 0.7 s per section; the worker's tests can't load numpy or torch. A match under 0.5 fails the step instead of making an out-of-sync Short.
  - **VFR sections** are re-encoded to constant fps.
  - **Output:** `video/index.json` and `probe.json`.
- **Readers of video use `locate`:** render (each EDL input seeks into its section), camfind (a Short's spans lie in one section) and the avatar check (samples spread over the downloaded video).
  - Shots and faces run per section and are merged at source time, with shots renumbered and tracks pointing at them.
- **Disk cleanup** also frees `source-audio.m4a` and `video/`.
- **yt-dlp `--file-access-retries 20`.** A download piece briefly locked by antivirus failed TheBurntPeanut's full download overnight (WinError 32 after 3 retries).
- **Measured live (2026-10-04):**
  - **YouTube (Gigi Murin, 5 h):** the audio, 156 MB in 20 s; two 3-min 1080p60 sections in 27 s, placed 1 ms from the asked time (match 0.996).
  - **Twitch (Sinder, 5.4 h):** the audio, 363 MB in 4.8 min (the old full download of a similar stream took 1 h 37 min); two sections in 53 s, placed exactly.
  - **YouTube's single-file formats (AV1 + Opus)** never finished a section, so they're no longer allowed.
- **The simplifier's review: fixed test-first.**
  - The Queue's time left now reloads after fetch-audio, not only after fetch.
  - The audio download's last resort is `wa*`; plain `wa` is audio-only and could never be the fallback.
  - fetchSections starts no new section after a failure and waits for the running ones (no locked files on a retry).
  - A section whose first 20 s are silent is placed by its middle instead.
  - The search window is ±15 s, since Twitch cuts at segments up to 10 s apart.
  - Also simplified:
    - one `withBotRetry` and `lastLine` for all three yt-dlp callers;
    - a flat pipeline list;
    - the FFT's inner loop;
    - freeing disk in one loop, with only ENOENT ignored;
    - `locate` returns the section's start.
- **Known, not fixed (noted for Phase 10):**
  - An eval link and an app link share a job folder. Mixing the two modes would make the eval re-run shots and render against the sections.
  - The step-time estimates follow a link's pipeline, so a local file's time left is about 10 min too high.
  - A/V sync inside a downloaded section is trusted from the stream's own timestamps. It's checked by eye on the first jobs.
- **First real job on the new pipeline (Sinder, Twitch, 4.95 h, 2026-10-04): done in 1 h 14 min, with no failures.**
  - **Before:** 4 h 05 min for a 5.4 h stream, so about 3× faster per hour of stream.
  - **Steps:**
    - fetch-audio 1 min, audio 2, transcribe 10, diarize 20, audio-events 10;
    - Claude 8, fetch-video 2 (5 sections, 1.3 GB);
    - shots 5, faces 5 (on the sections only), render 6, review 2, judge 2.
  - **Shorts:** 6, of which 4 to post and 2 held.
  - **Disk:** 5.5 GB, against 15–20 GB before. Most of it is now `audio_48k.wav` (3.2 GB, 48 kHz stereo PCM for 5 h). A Phase 10 idea: render reads its audio from the m4a around each span.
  - **Sync, measured at every cut** (25 cuts): the section file's own sound at the render's seek against the stream audio the Short plays is 0 ms off at every cut (match 0.95–1.00).
- **Eval without the face and cut tags** (2026-10-04, `eval/reports/2026-10-04T0712.md`, CaseOh, Baelz, Calli). Compared with 2026-10-01:
  - finished Shorts rated: 85% (10 rated), was 79% (17);
  - top 3: 93%, was 89%;
  - ranking agreement: 100% (7 pairs), was 87%;
  - no Bad Short passed the gate.
  - 6 of the 16 Shorts are new moments without a rating (`pnpm eval judge`).
  - **Verdict:** no drop on what's rated.
  - **xQc wasn't run.** The app's job of the same VOD shares its folder, and disk cleanup had freed its video, so the eval re-downloaded it and was stopped for low memory while transcribing.
  - **New option:** `pnpm eval <id> …` runs only the named videos.
- **The user watched the Sinder Shorts in the app and found them fine (2026-10-04).**
- **Found overnight (for Phase 10):**
  - Several Hololive YouTube RSS feeds answered 500/404 at the 03:09 check. Fallback: the uploads playlist through the API, 1 unit.
  - The failed TheBurntPeanut job is an automatic one, so a Retry waits for the night window.

**Phase 8 built (2026-10-03), test-first.** Each behaviour's test was written and run red before the code.
- **The stats pull** runs every 6 hours in the daemon.
  - **What it reads:** each published Short's numbers over its first 7 Pacific days, via one YouTube Analytics `reports` query per video: views, engaged views, average view %, average view duration, likes and subscribers gained.
  - **Timing:** a Short is first read on day 2, and its numbers are final on day 10 (the week plus YouTube's delay). After that it isn't read again. A Short with no rows once final is saved as zeros.
  - **Not tracked:** Shorts kept private and published by hand in Studio.
  - **Alerts:**
    - a 403 `accessNotConfigured` asks you to enable the API;
    - any other 403 asks you to reconnect the channel;
    - an expired login raises the existing reconnect alert.
  - **Checked live on 2026-10-03:** the existing `youtube.readonly` login reads Analytics, all six metrics work in one query, and the response matched the fixture's shape. No reconnect is needed.
- **Labels:** over a niche's latest 60 final Shorts, the top quarter by average view % (ties broken by engaged views) are winners and the bottom quarter losers.
- **The learner** works per connected channel.
  - **When:** 20 or more final Shorts, a week since the niche's newest version, and 5 new final Shorts.
    - It counts from the newest version, not the active one, so a rollback isn't undone by the next run.
    - Learn now skips the wait but not the 20.
    - It skips learning if fewer than 3 winners still have their files.
  - **How:** one Claude call (`prompts/learn{,-system}.md`) gets:
    - the active profile's patterns;
    - each winner and loser, best first: title, hook text, spoken words from the render EDL, the design step's `why`, the creator, and the numbers.
  - **The result:** a new active `style_versions` row with new patterns and notes, and the 3 examples from your winners (a loser as an example is sent back for repair). The pacing stays.
  - It raises an alert.
  - Runs queue one after another, so a Learn now during the weekly run still happens.
- **The simplifier's review:** 5 bugs were fixed test-first:
  - the starting profile's row counted every channel's Shorts;
  - a rollback was undone within hours;
  - Learn now was dropped while a run was going;
  - fewer than 3 winners made Claude fail every 6 hours;
  - one failing video blocked all stats and learning.
  - Also, a quota 403 no longer says to reconnect.
- **New jobs** use the active version (`styleFor`) and record it in `jobs.style_version`. The CLI and eval keep the checked-in profiles.
- **Database migration 4:** `post_stats`, `style_versions` and `jobs.style_version`. It applied cleanly to a copy of the real database (now at version 5).
- **API:**
  - `GET /stats`: published Shorts with stats and labels, plus each niche's versions (the checked-in profile first in history) with their Shorts' average view %;
  - `PUT /styles/:niche/active`: rollback;
  - `POST /styles/:niche/learn`: 409 under 20 final Shorts.
- **App: a Stats screen** with, per channel:
  - Learn now;
  - versions with "Use this version" and their notes;
  - each Short's views, % watched, likes, subscribers gained, and its winner or loser badge.
- **Differences from the plan:**
  - The learn tests use inline Claude answers, as the Phase 4 profile tests do. A real `learn` fixture will be recorded once there are 20 final Shorts.
  - There is no separate `GET /styles`: `/stats` carries the versions.
- **Posting changes (the user's choice, 2026-10-03):**
  - Posting is on or paused in one place: a switch at the top of Settings that saves at once and says what it means.
  - The Posts screen only notes when posting is paused. The tray shows the status without a toggle.
  - There are now 3 posting times per channel: 21:30, 02:30 and 06:30 IST (noon, 5 PM and 9 PM New York time while US daylight saving lasts). The presets use these.
- **Found while building:** a daemon started by the dev app died silently when the app closed. This is likely the terminal's Windows job object; `detached: true` doesn't escape it.
  - It was started again outside any terminal, via WMI with the login entry's command. The login entry itself starts it the same independent way after a reboot.
  - A Phase 10 fix: the app starts the daemon like that too.
- **An older note in this file** suggested about 30 data points and medians. The product plan's guardrail of 20 is used; raise `MIN_TO_LEARN` if the first versions look noisy.

**Phase 7 built (2026-10-03), test-first.**
- **7a, channels and posting:**
  - **Connecting a channel:** browser sign-in with a loopback address and PKCE; the channel's title is confirmed in an alert; one niche per channel.
  - **The planner** fills each connected channel's slots for today and tomorrow, in local time and daylight-saving safe:
    - the gate's post verdict or your approval, never a rejected Short;
    - only allowed sources;
    - the freshest stream first, at most 2 from one source in a row, at most 30% overlap.
  - **The poster** runs every 5 min:
    - a missed slot moves to the next free one;
    - uploads go up a day ahead, private with `publishAt` and resumable;
    - the credit comes first in the description, and a `ref` finds a lost upload;
    - the quota ledger counts uploads per Pacific day;
    - quota, upload-limit and `invalid_grant` errors each get their own handling;
    - each upload is then checked: processed, published, a Short (heuristic), rejected, or private with "publish in Studio".
  - **App screens:** Channels (Google client file, connect or reconnect per niche, Twitch app), Posts (upcoming and done, cancel, Open in Studio), Alerts. Settings gains the posting slots and Pause posting; Clips shows each Short's post; Startup checks gains YouTube channels.
- **7b, discovery and the nightly window:**
  - Every 30 min when autonomous mode is on (a Home toggle):
    - allowed YouTube sources are read through RSS and `videos.list`;
    - Twitch sources through Helix, where the VOD of a stream that's still live waits;
    - a video must be finished, at least 30 min long, and from the last 3 days, and is queued once.
  - Jobs found this way run only in the nightly window (Settings, 00:00–08:00); Clip it runs at once.
  - The PC stays awake while a job runs: a PowerShell child calls `SetThreadExecutionState`. Its argument had to be converted to an unsigned number, which a real run caught.
- **7c, tray and alerts:**
  - Closing the window keeps Snipster in the tray: Posting on/paused, Pause/Resume, Open, Quit. The daemon keeps posting after you quit.
  - Alerts become Windows notifications, each raised at most once an hour: a channel to reconnect, quota, the upload limit, "publish in Studio", a rejected upload, a failed job, low disk (under 20 GB).
  - A daily summary comes after 21:00.
- **After the first live run (2026-10-03, the user):** Shorts uploaded and published end to end.
  - **Source checks** now run every N hours (Settings, default 6) instead of every 30 min, plus once soon after the daemon starts, which catches up after the PC was off.
  - **Start at login** (the user's choice, brought forward from the hardening phase) is a Settings checkbox. It writes a value under HKCU `...\CurrentVersion\Run` that runs `conhost --headless <daemon's node> start.ts`.
    - `start.ts` starts the daemon detached with its log.
    - The entry is rewritten at each daemon start, so a Node update can't break it.
    - A failure raises an alert.
    - `reg.exe` couldn't be run from Claude's sandbox. Check it once with Task Manager → Startup apps ("Snipster daemon").
- **Sources (2026-10-03):** 18 English-speaking creators from the user's top-20 list, picked after checking their real activity (Twitch Helix VODs, YouTube feeds).
  - **Streamers:** xQc, TheBurntPeanut, Jynxzi, Caedrel, Asmongold (zackrawrr), HasanAbi, IShowSpeed (YouTube), CaseOh, ohnePixel, Stable Ronaldo, summit1g, Emiru, Kai Cenat.
  - **VTubers:** Koseki Bijou (YouTube), Ironmouse, Neuro-sama (vedal987), Zentreya, Deme.
  - All are marked allowed, the user's call. Hololive allows monetized clips explicitly; the others have no written policy.
  - **Left out:**
    - non-English creators (captions aren't translated);
    - Nijisanji (needs registration and approval to monetize);
    - eliasn97 (no public VODs);
    - Tfue (on Kick);
    - BaianoTV (YouTube dormant).
  - **A dry run** of discovery on the real APIs found 37 finished streams in 3 days (IShowSpeed: none).
  - **The nightly limit** (Settings, default 3): at most that many found streams wait in the queue, and nothing is queued while the nightly window is open. The newest stream of each creator goes first.
  - **To watch:**
    - Stable Ronaldo's latest stream was titled as his last.
    - Caedrel co-streams Riot esports broadcasts (rights).
    - HasanAbi is political.
    - Asmongold is mostly reactions to third-party video.
    - The VTubers have no avatar box yet, so they use the full-frame layout until one is drawn.
- **Last changes before the commit (2026-10-03):**
  - **The nightly limit** is set to 1, with − / + on Home.
  - **"Other" sources** have no channel link: they're for links you paste yourself, and are never checked for new streams. The database stores them as '' because the column is NOT NULL. "Other (streamers)" and "Other (vtubers)" were added.
  - **YouTube frames for the cam box:** a segmented HLS format is now preferred, which jumps to the time. A single 4 GB YouTube file had hung the grab for more than 5 minutes; the same frame now takes 5 s. Temp cleanup retries on EBUSY.
  - **Avatar boxes:** drawn for Deme and Ironmouse. Neuro-sama and Zentreya stay without one (no fixed avatar spot, so the full frame is used). Bijou is to be retried now that YouTube frames load.
- **More sources (after the commit, 2026-10-03):** 24 more, each checked for English streams with public VODs in the last 14 days. That makes 44 sources.
  - **VTubers (18):**
    - Hololive EN on YouTube: Mori Calliope, Takanashi Kiara, Ninomae Ina'nis, IRyS, Ouro Kronii, Hakos Baelz, Shiori Novella, Nerissa Ravencroft, FUWAMOCO, Elizabeth Rose Bloodflame, Gigi Murin, Cecilia Immergreen, Raora Panthera;
    - Dokibird (YouTube);
    - on Twitch: Shoto (shxtou), Henya the Genius, Sinder, Nyanners.
  - **IRL/travel streamers on Twitch (6):** Robcdee, Jinnytty, JakenbakeLIVE, ExtraEmily, Marlon, Hachubby. They use the single-face layout. Face-follow cropping (cam-follow) is the planned fix for moving cameras, once Phase 8 numbers show IRL Shorts are worth it.
  - **Left out:**
    - Projekt Melody (18+);
    - filian, Silvervale, Bao, Nimi, Juniper, Pippa (no VODs in 14 days);
    - Fanum (VODs too short).
  - The user draws the avatar boxes for these from VOD links. Until then they use the full-frame layout.
- **The nightly limit counts per channel (2026-10-03, the user's choice):** at 1, each night clips one streamer and one VTuber stream, so both channels get daily uploads.
  - Discovery checks only the sources of channels that still have room.
  - The labels on Home and in Settings say "per channel, per night".
- **Database migration 3:** channels, posts, alerts, the quota ledger, `jobs.origin` and `sources.external_id`. It applied cleanly to a copy of the real database, and every new route answered.
- **Fixtures:** `fixtures/{youtube,twitch,feeds}` were written from the documented shapes. Replace them with recorded responses after the first live calls.
- **Not done yet (needs you):** the Google and Twitch setup, connecting both channels, and the first live upload, which tests whether `publishAt` works before the audit. Telegram comes later.
- **Known limits:**
  - Changing the slot times doesn't move posts that are already scheduled.
  - Members-only YouTube videos can't be told apart in the feed; their job fails with an alert.
  - Collabs streamed on two channels aren't deduplicated.

**Built (2026-10-02), test-first.** Each behaviour's test was written and run red before the code.
- **The daemon now runs jobs.**
  - One at a time, oldest first, through the full pipeline with the job's source (cam box, niche style profile) and the app's settings.
  - Live job events over SSE (`/events`).
  - A job left running by a stopped daemon is requeued and resumes from cached steps.
  - A usage limit retries the job after 30 min.
  - A not-allowed source is refused when the job is created and again before it runs.
  - Each job's log goes to `jobs/<folder>/logs/job.log`.
- **The database (migration 2)** adds sources (name, channel link, niche, allowed, cam box), clip decisions and settings. `jobs.source_id` is new.
- **New API routes:**
  - `/sources` (create, read, update, delete), plus `/sources/frame` (one frame of a VOD; only 2 s are downloaded);
  - `/niches`, `/jobs`, `/clips` with decisions, `/settings`, and the `/events` SSE stream.
- **Settings reach the pipeline:** each Claude step's model and effort, Shorts per video (design), and posts per video (the safety gate's cap).
- **The app has six screens:**
  - Home: paste a link, pick an allowed source, press Clip it;
  - Queue: live step checklist;
  - Clips: vertical players, the gate's verdict and reasons, Approve / Reject / Undo / Open folder;
  - Sources: add or edit, with the cam box drawn on a frame and a VTuber avatar toggle;
  - Settings;
  - Startup checks.
- **Video playback:** a `snipster-media://` protocol serves only `jobs/<12-hex>/shorts/NN.mp4|jpg`, with Range support for seeking. `webSecurity` stays on.
- **Disk cleanup (user's choice, brought forward from the hardening phase):**
  - A finished job's source video and audio (15–20 GB for a long stream) are deleted once every one of its Shorts is approved or rejected, or 7 days after it finished. The daemon checks hourly.
  - The Queue has a "Free space" button.
  - The Shorts, thumbnails, edit plans and analysis stay. Undecided Shorts keep the source until then, so they can still be fixed.
- **Manual walkthrough (the user):**
  1. Add CaseOh and draw his cam box.
  2. Clip a short VOD and watch the queue live.
  3. Approve and reject Shorts, and open the folder.
  4. Change a model setting.
  5. Check that the startup checks still work.
- **Notes:**
  - The app reuses a daemon that is already running. After a code update, stop the old daemon (end its node process) so the app starts the new one.
  - Old Phase 0 test jobs have no source, so the runner fails them ("the job has no source").
- **Queue follow-up after the first real job (2026-10-02, plan `docs/plans/2026-10-02-queue-progress.md`).** The job was a 3 h Twitch VOD at 1080p60, 11 GB. The Queue showed no sign of life, the disk sat at 100%, and diarize failed with "HF_TOKEN is not set".
  - **Each job card shows:**
    - the overall step ("step N of 21"), an overall bar and the estimated time left;
    - the running step's bar, with real progress for the download, transcribe and audio events, and an estimate for the other steps;
    - every step's tick;
    - a live log you can expand, with each step's start, end, duration and failure, in local time;
    - a **Retry** button on failed jobs, which resumes at the failed step.
  - **Time left** uses `STEP_COSTS` in shared: the per-step times measured from the eval jobs. A core test keeps it in pipeline order.
  - **New daemon pieces:**
    - `log` and `progress` events (progress at most once a second);
    - `GET /jobs/:id/log` (the last 200 lines plus the source duration);
    - `POST /jobs/:id/retry`.
  - **Fetch:**
    - A downloaded mp4 is renamed rather than copied, and `+faststart` is gone, which saves about 33 GB of disk I/O on that job.
    - The download timeout went from 60 to 240 minutes.
    - yt-dlp progress is parsed from `--progress-template`.
  - **The daemon runs at below-normal priority**; ffmpeg, the worker and yt-dlp inherit it.
  - **Diarize accepts the saved `hf auth login` token** (`huggingface_hub.get_token`), and the startup check accepts it too. A daemon started by the app doesn't see an `HF_TOKEN` set in some other terminal.
  - **Measured on that job (RTX 4050):** fetch remux 16 min (now gone), audio 2 min, transcribe 7.5 min for 3 h.
- **The first real job's result (xQc, 3 h): only 1 Short of 6 reached Clips, and it was held.**
  - **Where they went:**
    - Design skipped 1 (a news read-out with no reaction from xQc).
    - Review dropped 4 for a broken facecam panel.
    - The judge held the last one for framing.
  - **The cause is the fixed cam box.** xQc's cam moves with every scene: it sits on the left at about 17–47% of the height in GTA, in the bottom-left corner on the browser, and isn't there at all in some GTA scenes. The saved box (the top-left 30%) caught the HUD, the top of his head, or a browser sidebar.
  - **`reframe.ts` uses the cam box for every piece without checking that a face is in it.**
  - **Face detection can't rescue this.** It runs at 640 px wide, so a facecam face is about 30 px, which MediaPipe's short-range model misses: only about 3.3k samples in 3 h, mostly faces in the videos he watched.
- **Fixed by "facecam per piece" (2026-10-02, plan `docs/plans/2026-10-02-facecam-per-piece.md`), tests first.**
  - **The test that settled the design:** on 4 xQc frames, the landmarker found nothing on the whole frame, at 640 or 1920 px. On full-resolution edge tiles it found his face in every scene with a cam, and nothing in the one scene without.
  - **The scan:** the render step compiles each Short once to get its source spans, then a new worker command, `camfind`, scans those spans: 2 fps, 4 edge tiles, results cached in `shorts/NN.cams.json` per spans. The Short is then compiled again with what the scan found.
  - **Which face is the cam** (`core/src/edl/cam.ts`, `camFor`, per piece):
    - a tiny face (under 1% of the frame) near an edge, in at least half the piece's samples;
    - on a tie, the face seen through more of the Short.
    - This rules out podcast guests, faces in watched videos, game characters passing by, and a TikTok streamer inside the browser.
  - **The saved box** is used as drawn when the face is inside it; otherwise the cam panel is built around the face.
  - **No cam face means no stream layout**; the usual rules apply instead (single, or the full-frame fallback).
  - **VTuber avatars:** unchanged (always their box, plus the avatar check).
  - **`detectStreamCam` (whole-video, 640 px) is deleted**, along with the saved-box-without-scan path in `frameFor` and its full-screen-cam guess.
  - **Render version 17**, so old Shorts render again.
  - **Checked on the real xQc moments of the old Shorts:**
    - 02: 16 of 16 pieces use the GTA cam (left-middle).
    - 03: 12 of 12 pieces use the browser cam (bottom-left), not the TikTok face.
    - 04: 22 of 22 pieces have no cam, so they use the fallback.
    - 06: 9 of 9 pieces use the GTA cam.
    - The rendered layout shows his face in the cam panel.
  - **Eval:** `xqc-gta-react` was added to `eval/set.json` with no cam box. The Sources screen says the streamer box is optional.
  - **Known:** the cam panel is a little wider than xQc's overlay, so a strip of game shows on its right. The scan adds about a minute per job.
  - **CaseOh regression check (real scan of eval Shorts 01–03):**
    - His facecam face is 0.6–0.9% of the frame, under the 1% limit.
    - 01: 8 of 8 pieces use his saved box. 02: 14 pieces use the saved box; 3 have no cam.
    - 03: no cam. His camera is full screen over the Twitch dashboard there, so the single face crop applies; the old fixed box would have shown the dashboard sidebar.
  - **Not yet run:** one full job in the app with the new render (the user chose to commit first). Run the xQc VOD again (it downloads again, about 11 GB) as the first check after the commit.
  - **The source files were freed** once the only visible Short was decided, so a re-render downloads the VOD again.

**Token cuts still open (user's call):** Sonnet for discovery, rank and review; one discovery call with all three lenses.

**Eval expansion (only if needed):** the eval stays CaseOh, Baelz and Calli. If the user reports a problem a wider eval would catch (for example a creator only the profile has seen, or Shorts that overfit to CaseOh or Hololive habits), add 1–2 creators per niche. Candidates: a Kai Cenat or Jynxzi VOD, and an Ironmouse or Kobo VOD (finished, 2–4 h).

**Posting rules to respect in Phase 7** (hololivepro.com/en/terms):
- credit the source URL and title at the top of the description;
- upload only after the VOD is public;
- no Content ID.

Other agencies and streamers have their own rules; check them per creator.

**Phase 7 checklist from the user's uploader spec (2026-10-02).** The stack stays the same (no n8n or LangGraph); only these ideas carry over:
- Upload as private with `publishAt`, so YouTube publishes on time even when the PC is off.
- Approve or reject from the phone through the Telegram Bot API. Whitelist the chat ID, and make a double tap harmless.
- **Uploads:**
  - Put an idempotency key in each description, and check recent uploads for it before retrying a lost response.
  - Upload in resumable sessions and retry 5xx errors with backoff.
  - If a file is gone, re-check it right before uploading.
- **OAuth:**
  - After authorizing, check `channels.list?mine=true` against the intended channel; the Brand Account picker makes the wrong pick easy.
  - A consent screen left in Testing mode makes the refresh token expire after 7 days.
  - On `invalid_grant`, pause the channel and ask to re-authorize.
- **Quota:**
  - Keep a ledger that resets at midnight Pacific. Checked 2026-10-03: uploads have their own bucket of 100 a day per project, and other calls share 10,000 units (the spec's "~1,600 units, ~6 a day" is out of date).
  - Treat `quotaExceeded` as the truth; defer `uploadLimitExceeded` for 24 h.
  - Never use `search.list`.
  - An unverified project uploads private only until the API audit passes, so apply early.
- **Scheduling:**
  - Missed slots are re-spaced from now, never uploaded in a burst.
  - At most 2 Shorts from the same streamer in a row, fresher streams first.
  - Times are stored in UTC.
- **Verify:**
  - Poll `videos.list` until processing finishes.
  - It counts as a Short if `youtube.com/shorts/{id}` doesn't redirect to `/watch`.
  - Record any rejection reason.
- **Discovery:**
  - YouTube: read the RSS feed, then keep only videos that `videos.list` shows have finished (`liveStreamingDetails.actualEndTime`).
  - Twitch: Helix `/videos?type=archive`.
  - Store channel IDs, not handles.
  - Skip live, members-only and premiere videos, and VODs that are still processing (retry for up to 24 h).
  - Dedupe collabs posted on two channels.
- **Alerts:** group identical errors (at most one per hour), add an external heartbeat, and redact tokens.
- **Phase 8 analytics:** compare snapshots taken at the same age (48 h and 7 d), use the median, and wait for about 30 data points before changing anything.

**Deferred from Phase 3:**
- ASR chunk edges: overlap the 30-minute chunks by a few seconds;
- an oEmbed metadata fallback is cached for good;
- yt-dlp cookies (Phase 7);
- chunked diarization;
- faster shots on 60 fps;
- endings that felt cut off (Baelz 02, CaseOh 03).

## Phase checklist
- [x] Dev environment (docs/dev-environment-plan.md)
- [x] Product plan adapted (docs/product-plan.md, ADR-0004..0006)
- [x] Phase 0 – Scaffold: schemas, SQLite, runLlm, startup checks, step runner + cache, daemon API, app status screen
- [x] Phase 1 – Media analysis: S1–S4 (fetch, audio, transcribe + diarize, shots, faces, speaker map, audio events, signals)
- [x] Phase 2 – Moment engine + eval: S5–S7, `pnpm eval` + `pnpm eval judge` (your ratings; official Shorts optional)
- [x] Phase 3 – EDL + renderer: EDL intent, compiler, validator, reframe, captions, ffmpeg render, S8 (first clips)
- [x] Phase 4 – Style profile: per-niche profiles from clip channels, used by S8 design and the niche discovery lens
- [x] Phase 5 – Review + judge: contact sheets, S10 patch loop, S11 judge as a safety gate (audience benchmark), hold queue data
- [x] Phase 6 – App UI: home, queue, clips, sources, settings, startup checks; queue progress and log; facecam per piece
- [x] Phase 7 – YouTube + daemon autonomy: OAuth, uploads, quota, RSS, nightly window, tray, notifications, start at login
- [x] Phase 8 – Learning loop: analytics, weekly style updates, rollback, stats (built; first learning once 20 Shorts per channel have final stats)
- [x] Phase 9 – Speed: audio first, video only around the designed Shorts (plan: docs/plans/2026-10-03-phase-9-speed.md)
- [x] Phase 10 – Hardening (plan: docs/plans/2026-10-04-phase-10-hardening.md)
- [x] Phase 11 – Redesign: every screen rebuilt from the user's HTML mockups (plan: docs/plans/2026-10-04-phase-11-redesign.md)
- [x] Phase 12 – Standalone Windows app: installer, bundled tools, first-run worker setup (plan: docs/plans/2026-10-04-phase-12-windows-app.md, see "As built")

## Log
- 2026-09-26: scaffolded the repo, tooling, guardrails, and Claude Code configuration.
- 2026-09-26: adapted the product plan to the repo and current tools (ADR-0004 EDL intent, ADR-0005 claude -p, ADR-0006 media/ML stack).
- 2026-09-26: Phase 0 done (plan: docs/plans/2026-09-26-phase-0-scaffold.md, see "As built").
  - Built:
    - the daemon (node:sqlite, local HTTP API with token, daemon.json);
    - `runLlm` (stdin prompt, isolation flags, draft-07 schema, Zod re-validation with one repair, QuotaError from `rate_limit_event`);
    - startup checks;
    - the manifest-cached step runner;
    - the app Status screen through the daemon;
    - `pnpm snip checks | probe-llm`.
  - Verified live:
    - the probe loads only StructuredOutput, no MCP servers, and built-in plugins only;
    - the app shows real checks through one daemon.
  - Hooks now run tools through `mise exec` even from a terminal with a stale PATH.
- 2026-09-26: Phase 1 built (S1–S4, `pnpm snip run`); ML group installed (whisperx 3.8.6, torch 2.8.0+cu128, mediapipe 1.0.1); PySceneDetect→ffmpeg scdet and PANNs→AST (ADR-0006 amendment). Verified live except diarization and real faces. yt-dlp comes from yt-dlp.exe in the repo root (gitignored) when present, otherwise from PATH.
- 2026-09-27: Phase 2 built.
  - Tagged transcript, including lines for stretches without speech and fast-cut tags.
  - Three genre-neutral discovery passes; the story pass also names speakers.
  - Merge, and a Swiss tournament: random A/B order, close calls asked again reversed.
  - `pnpm eval`: matches official Shorts to the episode (duplicate copies such as a cold open are ignored).
  - Audio events gained screaming, gasp, explosion, crowd and crying.
  - The Deno check now asks yt-dlp which JS runtime it found; a package-manager install of Deno is a .cmd shim that a spawn without a shell cannot run.
- 2026-09-27: Eval switched to the user's own ratings: a `previews` step, then `pnpm eval judge` (a local page with Good/OK/Bad, clips in time order with no scores). Ratings are stored by time span in eval/judgments/. The report shows top-5/8 quality, ranking agreement and quality per lens; official Shorts are an optional second signal. Smoke-tested the previews and the judge server on the Phase 1 synthetic clip.
- 2026-09-27: First real eval run on 5 videos (18 min to 2 h 37 min): 79 candidates with previews, ~11 Opus calls per video, no failures. It survived a network drop by rerunning from the cache.
  - Phase 1 real-footage check done (Huberman × Goggins):
    - pyannote found 2 speakers, and the story pass named them correctly.
    - Face tracks are correct.
    - Speaker map: about 11 of 12 labels right in a spot check; listening faces stay unlabeled.
  - Fixed: Whisper can drop punctuation for a stretch, which made 54 s "sentences"; run-ons over 15 s are now split at the best pause (transcript v2).
  - Phase 3 inputs:
    - The speaker map gives confidence 1.0 when only one speaker talks in a shot (no contrast); fix this before reframe relies on it, and measure the wrong-person rate.
    - AST pads 2 s windows to 10 s, so audio-events takes ~20 min on a 2.6 h episode; try fp16 or batching.
    - The tagged transcript of the 2.6 h episode is ~137K tokens; transcripts over ~3.5 h need chunking.
- 2026-09-28: Phase 2 eval baseline, rated by the user (eval/reports/2026-09-28T1717.md).
  - Ratings: 3 good, 20 ok, 56 bad of 79.
  - Top-8 quality 18%. Ranking agreement 55% overall (76% commentary, 66% podcast, 25% tech news).
  - The best source was Huberman × Goggins (38% top 8); the tech tutorial scored 0%.
  - User verdict: the moments are good raw material, but a 40–60 s straight cut is "just a clip from the video". A Short must be a ≤30 s edit that opens on the strongest hook and keeps only attention-grabbing parts.
  - Also: tutorials and news round-ups don't clip well; pick clip-friendly sources.
  - The ranking can't be judged fairly until it ranks edited Shorts. Re-measure in Phase 3.
- 2026-09-30: Phase 3 committed (1142561).
  - Hook-first Shorts: an EDL intent by word index, compiled to a render EDL.
  - Layouts: single, split, stream (facecam or VTuber avatar box) and fallback.
  - Clean captions, loudnorm to −14 LUFS.
  - Final ratings: CaseOh 1 Good / 4 OK, Baelz 3 Good / 2 OK, Calli 2 Good / 1 OK / 1 Bad.
  - Gaming streamers and VTubers are the niches, on separate channels.
- 2026-09-30: GitHub changes.
  - Removed the `claude` and `claude-review` workflows: no Claude Code on GitHub.
  - Fixed the task issue template. GitHub rejected its flow-style YAML because a comma inside a description started a new key.
- 2026-09-30: Phase 4 done: niche style profiles (streamers, vtubers) guide the design step and the niche discovery lens; the VTuber avatar check; fetch falls back to YouTube's mobile web client on the bot check. Ratings 15 Good / 1 OK of 16 (Phase 3: 6 Good of 14).
- 2026-09-30: Phase 4 committed (dd0b33b).
  - Niche profiles: streamers (8 channels, 32 Shorts) and vtubers (7 channels, 28 Shorts).
  - The avatar check skips VTuber Shorts whose avatar has left its box.
  - The fetch step falls back to YouTube's mobile web client when the bot check blocks it.
  - Final ratings: 15 Good / 1 OK of 16.
- 2026-10-01: Phase 5 done.
  - S10 visual review (pass / fix / drop, ≤ 2 rounds).
  - S11 judge as a safety gate. The rubric judge scored only 57% on real hit/flop pairs, about chance, which led to the switch.
  - The discovery transcript is cached across passes: about −55% Claude cost on discovery.
  - `pnpm snip benchmark`.
- 2026-10-02: Phase 5 committed (1c55fca). Phase 6 built test-first: the daemon job runner, sources, decisions, settings, SSE, and six app screens.
- 2026-10-04: Phase 10 done (built test-first).
  - Separate eval folders, the YouTube feed fallback, Claude logins that wait, yt-dlp kept current (daily stable, then nightly on failure), Retry running now, and no 48 kHz wav for links (about 2.3 GB per long stream).
  - Every row of the failure table is mapped to its tests.
- 2026-10-04: Phase 9 done (built test-first).
  - The first real job (Sinder, 4.95 h) took 1 h 14 min (about 3× faster) on 5.5 GB of disk (was 15–20 GB). Every cut is in sync.
  - The eval shows no drop without the face tags.
  - The pre-push and other hooks now run through `mise exec`.
  - New phase order: 10 Hardening, 11 Redesign, 12 Standalone app.
- 2026-10-03: Phase 8 built (ADR-0009, learned style versions).
  - The stats pull, labels, the learner, rollback and the Stats screen.
  - 24 more sources (Hololive EN, indie VTubers, IRL streamers).
  - The nightly limit now counts per channel.
- 2026-10-03: Phase 7 done (built test-first; the live uploads were verified by the user).
  - 7a posting, 7b discovery and the nightly window, 7c tray and alerts.
  - Start at login, brought forward from the hardening phase.
  - 18 creator sources and 2 "Other" sources.
- 2026-10-02: Phase 6 done.
  - The first real job (xQc, 3 h) ran end to end in the app.
  - It led to the Queue's progress, time left and live log; Retry; renaming the download instead of copying it; below-normal priority; the saved Hugging Face login; and the facecam found per piece.
- 2026-10-04: repo dressed as an open-source project, still private: AGPL-3.0 license (the user's choice), README, CHANGELOG, CONTRIBUTING, SECURITY, Code of Conduct, issue templates, description and topics, and a GitHub release per phase (v0.1.0–v0.11.0). The secret scan of the full history found nothing. Phase 12 planned.
- 2026-10-04: Phase 12 done: `Snipster Setup 1.0.0.exe` (electron-builder, approved), the bundled daemon on the app's Node, first-run worker setup, the switch-over from the dev setup, Settings › App (version, data folder, licenses), docs/guides/install.md. Installed on the user's PC: one daemon, all startup checks pass.
