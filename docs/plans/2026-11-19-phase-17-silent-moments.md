# Phase 17: Silent moments (gameplay with no speech)

## Context
Snipster finds moments from the transcript. Every step from discover to render refers to sentence or
word numbers, so a great gameplay moment where the streamer says nothing has two problems:

- **It can't be picked.** A stretch without speech is an un-numbered `[—]` line
  (`moments/tagged-transcript.ts` `GAP_S`, `gapLine`). Claude can only include it by bracketing it
  with spoken sentences. A chat spike or a viewer clip that overlaps no sentence is lost. A cut with
  no speech at all fails with "The transcript is empty" (`steps/discover.ts:160-163`).
- **It is cut out even when picked.** The editor removes every pause over 0.3 s between words unless
  an explosion, crash or siren covers it (`edl/tighten.ts` `cutBetween`).

**User decision (2026-11-19):** build a way to clip gameplay that has no speech, after researching
how gaming clippers do it.

**Research (2026-11-19; vendor pages are marketing, said so):**
- No clipper finds silent moments in a brand-new game from the picture alone. Medal and Overwolf
  Outplayed read events the game reports; Allstar reads demo files; NVIDIA Highlights is an SDK the
  game calls; Athenascope and Powder trained a model per game's HUD. None of that exists for GTA 6
  on someone else's stream.
- For unsupported games every tool falls back to four signals: audio spikes against a local
  baseline, sound classes, chat bursts and viewer clips. Snipster already collects all four; they
  just can't point at silence.
- Twitch Auto Clips runs speech-to-text plus chat, and Twitch advises narrating out loud. An
  open-source GTA 6 clip plugin states the same gap ("misses untranscribed incidents").
- Papers: on PUBG streams the streamer's face and audio caught more highlights (52 % and 56 %) than
  game footage (29 %). Chat peaks trail the moment by 5–25 s. Loudness helps only against a local
  baseline.
- Vision models: asked cold whether FPS gameplay is engaging, three models scored below the
  majority baseline and over-rated explosions and blood ("sensation bias"). Shown a labelled grid
  of frames they describe a scene well; 2×2 to 3×3 tiles keep the detail. Claude may hallucinate on
  images under 200 px, so Kick's 160p track is not usable.
- So: Claude's eyes describe, and chat, clips and sounds judge.

Sources: medal.tv/auto-clipping · dev.overwolf.com (GEP) · developer.nvidia.com/highlights ·
help.twitch.tv/s/article/auto-clips · powder.gg/highlighting/voice-models ·
eklipse.gg/features/ai-highlights · github.com/ColinGPT9/Grand-Theft-Auto-6-Clips-Kitty-Plugin ·
research.gold.ac.uk/id/eprint/24109 (face and audio) · arxiv.org/abs/1910.12201 (Lightor, chat lag) ·
aclanthology.org/D17-1102 (chat and vision) · aclanthology.org/2026.emnlp-main.1636 (sensation
bias) · arxiv.org/abs/2403.18406 (image grids) · platform.claude.com/docs/en/build-with-claude/vision.

## Core idea: ticks
ADR-0004 holds: Claude writes indices, never timestamps. Silence gets an index.

- A gap of 3 s or more becomes one or more **silent sentences** (equal parts of at most 10 s), each
  made of about 1 s **ticks**: words with `text: ''`, `silent: true`, `confidence: 1`, `speaker: ''`.
  Words and sentences stay one numbered sequence, so discover, merge, rank, grade and design refer
  to silence without a new schema.
- **The rule, as Claude reads it:** "A tick is one second of footage without words, with an index
  like a word. Ticks at the start or end of a segment play. Ticks between spoken words inside a
  segment are a pause and are cut like any pause. To show a silent stretch, start or end a segment
  on its ticks."
- Shorts that never start or end on a tick compile exactly as today. The game-sound hold,
  `keepPauses` and narration holds work unchanged on the real gap.
- Names: "silent sentence" and "tick" in code, "no-speech line" for Claude. Not "beat":
  `edl/beats.ts` (punch-ins) and the prompts ("quiet beat") already use that word.
- Cost, measured on 40 real `transcript.json` files: silence in gaps of 3 s or more is 9–59 % of a
  stream (median about 30 %). On job `2f9fcea90c97` (6.1 h, 51 % silent, 750 gaps) the discover
  prompt grows from about 81K to about 98K tokens over its 4 parts: about +4K per call. Words grow
  about 35 %.

**Why 17a comes first.** Ticks touch each other and their neighbours, so every "gap between words"
rule would change for all Shorts the day a transcript has ticks: tighten would keep every selected
silence, the ending hold and the crash lead-in would drop to zero, a narration line anchored before
a silence would have no room, and action Shorts would stop being action. 17a makes the editor
handle ticks before any transcript contains one.

## Features (built in order; each ends with `pnpm check` green)

### [x] 17a. A tick-tolerant editor (no behaviour change yet)
No transcript has ticks yet, so nothing re-runs and no version is bumped.
- **Schema** (`packages/shared/src/transcript.ts:24-46`): `silent: z.literal(true).optional()` on
  `WordSchema` and `SentenceSchema`. Pure helpers there: `spokenBefore(words, i)`,
  `spokenAfter(words, i)`, `interiorTick(words, range, i)` (a tick with spoken words on both sides
  inside the range).
- **`shared/src/edl.ts` `endsThought` (17-21):** true when the last word, or the word after it, is a
  tick. (Today a Short that ends without punctuation before a long pause passes on the pause; with
  ticks that gap is 0.)
- **`shared/src/narration.ts`:**
  - `roomOf` (39-49): room runs to `spokenAfter`, capped at `NARRATION_MAX_S`. For a tick anchor
    that is the rest of its tick run.
  - `lineErrors` (53-70): an anchor on an interior tick is an error ("that silence is cut; anchor
    the spoken word before it").
- **`core/src/edl/tighten.ts`:**
  - `tightenRange` (105-132): filter interior ticks next to `isLoneFiller`, so `cutBetween` sees the
    real gap.
  - `toRun` (47-62): `before` and `after` come from `spokenBefore` and `spokenAfter`.
- **`core/src/edl/compile.ts`:**
  - `captionsOf` (151-177): no caption for a tick; the `thumbnailWord` lookup still sees ticks.
  - `speakerOf` (110-118): ignore ticks, so a silent piece gets `null`, which `frameFor` takes.
  - `holdEnding` (180-190): use `spokenAfter`.
- **`core/src/edl/action.ts` `speechless` (12-17):** add each tick's span.
- **`core/src/moments/merge.ts` `lowConfidenceShare` (79-85):** spoken sentences only.
- **`core/src/steps/judge.ts` `spokenText` (32-42):** skip ticks; a wordless range reads
  `(no speech)`.
- **`core/src/eval/evaluate.ts:72`:** pass spoken words to `matchClip`.
- **`core/src/test-transcript.ts`:** a row with empty text becomes a silent sentence of 1 s ticks.
- Reused unchanged: `checkRanges`, `checkFormat`, `trimIntent`, `placeNarration`, `punchIns`.
- Tests:
  - tighten: does play ticks at the end of a range; does play a tick-only range as one run; does cut
    ticks between spoken words like a pause; does keep a game sound in that pause; does still lead
    in on a crash when ticks come before the first word.
  - compile: does hold the ending 0.4 s when a tick follows the last word; does caption no tick;
    does place the thumbnail on a tick.
  - edl: does accept an ending on a tick, and before one.
  - narration: does give a spoken anchor its whole silent stretch; does refuse an anchor on a cut
    tick.
  - action: does call a tick-only Short action.
  - merge: does not call a moment unclear for its ticks.
  - judge: does write "(no speech)" for a wordless range.

### [x] 17b. Silence gets an index
**Ship with an empty queue.** Any job re-run after this (Retry, a queued job, a job stepped aside
for a live cut) rebuilds `transcript.json`; every index shifts and every later step runs again.
Finished jobs are untouched: trim, hook and heal read their old transcript and intents from disk.
- **New `core/src/analysis/silence.ts`** (pure): silent sentences for every gap of 3 s or more:
  between sentences, before the first, after the last up to `durationS`, and the whole file when
  there is no speech.
- **`buildTranscript(asr, turns, durationS)`** (`analysis/transcript.ts:137-148`) interleaves them,
  then numbers words and sentences once. `speakers` comes from spoken words only.
- **`transcriptStep(mode)`** (`steps/analysis.ts:93-104`, version 3): also reads `media.json`
  (links) or `probe.json` (full) for the duration. Call site `pipeline.ts:112`.
- **Signals:** `computeSignals` (`analysis/signals.ts:21-37`) adds `peakLufs`, the loudest 0.1 s
  sample in the sentence. `SignalsSchema` (`shared/src/analysis.ts:112-121`):
  `peakLufs: z.number().nullable().optional()`. `signalsStep` version 3.
- **Tagger** (`moments/tagged-transcript.ts`, `TAGGER_VERSION` 5):
  - Delete `GAP_S`, `gapLine` and the gap branches in `rangeLines` and `fullLines` (116-122,
    156-179).
  - `sentenceLine` (147-154): a silent sentence reads
    `[1203] (12:15–12:22) no speech [CRASH 1.2s] [LOUD]`. The word view adds `·{5510–5516}`.
  - `eventTagsBySentence` (61-78): today's three rules run over spoken sentences only, so laughter
    after a joke and `just before` stay where they are. An event that starts inside a silent
    sentence is also tagged there.
  - `chatTagsBySentence` (102-114): the last spoken sentence in the spike span, else the last silent
    one.
  - `clipTagsBySentence` (88-99): unchanged; it lands on silent sentences.
  - `[LOUD]`: the median uses spoken sentences only. A silent sentence is loud when its `peakLufs`
    is at least 6 LU over the median peak of the silent sentences within ±60 s (`ponytail:` on both
    constants; tune on the first GTA jobs).
- **Discover** (`steps/discover.ts:160-163`): the empty check fires only for a zero-length file;
  reword it.
- **Live:** `spikeCandidate` (`moments/live-cut.ts:37-58`) needs no change. It now returns the 40 s
  around the spike, silent or not.
- **Guard:** `editable()` (`daemon/src/api-edits.ts:18-38`) and `healClip`
  (`daemon/src/api-jobs.ts`) answer 409 unless `job.status === 'done'`. A re-run job has old
  intents beside a new transcript until design ends, and an edit in that window renders garbage.
- **Prompts, through `/llm-prompt`** (format only: `[—]` becomes an indexed no-speech line):
  - `discover-system.md` 5-6, 19, 23. Add to 16-20: a no-speech line with a sound, `[LOUD]`,
    `[CLIPPED]` or `[CHAT]` is often the moment; never pick untagged silence.
  - `grade-system.md` 6; `rank.md` 4; `grade.md` 4.
  - `design-system.md` 1, 4-5, plus the tick rule after line 15 and in line 32.
  - `review-system.md` 28: the tick rule applies.
- **Versions:** transcript 3, signals 3, `TAGGER_VERSION` 5. Merge, design, render, review and judge
  need no bump: each has `transcript.json` as an input.
- **Fixtures:** none re-recorded (no schema change). Update `tagged-transcript.test.ts`.
- **ADR-0004 amendment:** silence is indexed as ticks.
- Tests:
  - silence: does fill a 13 s gap with two silent sentences; does leave a 2.9 s gap alone; does
    fill before the first and after the last sentence; does fill a speechless file; does number
    words and sentences in time order.
  - tagger: does keep laughter on the sentence it follows when silence follows; does keep
    `just before` on the reaction and tag the crash on its silent line; does tag chat on the spoken
    sentence when one is in the span, else on the silent one; does not count silence toward the
    loud median; does mark a silent sentence loud against its neighbours; does show a tick range in
    the word view.
  - discover step (`fakeClaude`): does not throw on a speechless job.
  - live-cut: does pick the silent sentences around the spike.
  - api-edits: does refuse an edit while the job runs.

### [x] 17c. Wordless Shorts are legitimate (fixture pending, see PROGRESS)
- **`designSchema`** (`shared/src/edl.ts:150-172`): when at least half of the hook and segment
  seconds are ticks and `hookOptions` is empty, error "a Short with little speech needs hookOptions
  that say what is happening". Design version 5 (`steps/design.ts:216`).
- **Compilations:** `daemon/src/compilations.ts` skips a Short whose `streamWords(edl)` is empty,
  since its clips are word ranges.
- **Prompts, through `/llm-prompt`:**
  - `design-system.md`: 13 open on the strongest line or the action; 19 the event may be the
    payoff; 20 may end on the action's last tick; 25 hook options are required for a mostly silent
    Short; 26 `thumbnailWord` may be a tick; 32 the narrator speaks over ticks that play; 39-40 a
    reveal's hook may be ticks, and `freezeAt` may be a setup segment's last tick.
  - `grade-system.md` 9-11, 19, 22: a mostly silent moment is `strong` only with evidence
    (`[CLIPPED]`, `[CHAT]` or a game sound), else `maybe`. This is the cross-check against
    sensation bias.
  - `discover-system.md` 12: "a strong opening line or event".
  - `review-system.md` 11 (check 1), 20 ("The talking is the content"), 30 (drop).
  - `judge-system.md` 8-9, 12 and the lead-in of `judge.md` 11: few or no words is normal; judge
    the ending by the picture and the context by the on-screen text.
  - `framing-system.md` 5, 8: "the streamer", who may be silent.
  - `live-cut.md` 4; `live-design.md` 3 ("these words and ticks").
- **Fixture:** record `fixtures/llm/design.silent-moment.json` (a real silent GTA moment), with a
  case in `llm/recorded.test.ts`.
- Tests:
  - edl: does require hook options for a mostly silent Short; does accept a hook made of ticks;
    does accept a guess that freezes on a tick.
  - design step: does design a tick-only moment end to end.
  - compilations: does skip a wordless Short.

### [x] 17d. Look: Claude describes the silent candidates (live cuts and local files; fixture pending, see PROGRESS)
- **Step** `core/src/steps/look.ts`, between merge and rank (`pipeline.ts:121-122`), using
  `settings.models.review`.
  - Takes merged candidates whose spans are at least 50 % silent, the best 8 by `score`
    (constants).
  - One `runLlm({ imagesDir })` per candidate, following `framing/director.ts:66-99`.
  - Always writes `looks.json`; a `SchemaError` costs only that look.
- **Sheets** `core/src/look/sheet.ts` (pure args, tested as arrays): one frame every 2 s, at most 18
  (a longer span is sampled evenly), in 3×3 sheets of 512 px tiles from `source.mp4`. Each tile is
  stamped with its number and its source clock.
  - Tiles are numbered `1..N`, not by word index: ffmpeg can only stamp a counter or a time, and
    spans mix words and ticks. Claude answers with a tile number and code maps it to a word index
    (the same reasoning as the grid cells in ADR-0004).
  - Check on the bundled ffmpeg first: drawtext `start_number` and `%{pts\:hms\:offset}`.
  - Reuses `installFont`, `locate`, `fullIndex`, `freshLog`, `candidateText`.
- **Schema** `packages/shared/src/look.ts`:
  ```ts
  lookAnswerSchema(tiles) = z.object({ seen: z.string().min(1).max(300), visible: z.boolean(),
    payoffTile: z.number().int().min(1).max(tiles).nullable() })
  LooksSchema = z.object({ looks: z.array(z.object({ id, sentence, seen, visible, payoffAt })) })
  ```
- **Prompts** `look-system.md` and `look.md`: facts only, one or two sentences, the candidate's
  tagged lines for context, and any big on-screen game text (WASTED, BUSTED). That is the HUD idea
  at no extra cost.
- **Injection, one place:** `namedTagger` (`steps/discover.ts:59-64`) reads `looks.json` when it
  exists; `tags()` (`tagged-transcript.ts:134-144`) adds `[SEEN: … | payoff ·{5512}]`, or
  `[SEEN, nothing happens: …]`, on that sentence. Rank, grade, design and review get it as text.
- **Cache:** `looks.json` is not added to `TAG_INPUT_FILES` (discover runs before it exists and the
  manifest stats every input). It is added to the inputs of rank (`rank.ts:116`), grade
  (`grade.ts:62`), design (`design.ts:218-225`) and `REVIEW_INPUTS` (`review.ts:166-171`, which
  judge shares). `TAGGER_VERSION` 6.
- **Queue:** `look` in `shared/src/estimate.ts` and `app/src/renderer/src/lib/phases.ts`.
- **Prompt lines:** one `[SEEN]` legend line in `grade-system.md` 6, `design-system.md` 5 and
  `rank.md` 4. Extend the 17c evidence rule: `[SEEN]` with something visible counts, but a look
  alone never makes a moment `strong`.
- **Fixture:** `fixtures/llm/look.gta-silent.json`. Note the look step in the ADR-0004 amendment.
- Tests:
  - look step (`fakeRunner` and `fakeClaude`): does look only at mostly silent candidates; does
    stop at 8; does write an empty file when none qualify; does map a tile to its word index.
  - tagger: does show the look on its sentence.
  - rank: does re-run when `looks.json` changes.

### [x] 17e. Look for VOD links (built 2026-11-22 before the 17d live-cut check, by the user's choice)
- **Factor** `fetchSections` (`steps/fetch-video.ts:157-193`) into
  `fetchSections(ctx, jobDir, { url, ranges, dir, format })`. `INFO`, `sectionName` and
  `sectionArgs` take the folder and format. `fetchVideoStep` passes `video` and `SECTION_FORMAT`,
  so its params and version stay and no cached job downloads again.
- **Look in sections mode:** `sectionRanges` (`media/sections.ts:18-35`) over the chosen candidates'
  spans, downloaded into `look/` at `LOOK_FORMAT` (the 480p variants of `SECTION_FORMAT`, then
  `SECTION_FORMAT` itself). `placeSection` aligns them as now. The step deletes the mp4s
  afterwards. Inputs add `media.json` and `audio.wav`; params add the url and format.
- **Check before building** (researcher subagent): format ids with `yt-dlp -F` on one Twitch, one
  YouTube and one Kick VOD. A Twitch non-partner VOD may have only source quality.
- **Risks:** a second page read per job counts toward YouTube's 429 limit. A quiet section can fail
  `placeSection` (score under 0.5): catch that `MediaError`, log it and skip the look; rate-limit
  and login errors still stop the job.
- Tests: does download only the looked-at windows into `look/`; does leave `video/` and the
  fetch-video manifest alone; does skip a look whose section can't be aligned; does delete the look
  videos.

## Verification
- `pnpm check` green after each feature, then the `simplifier` subagent.
- 17a: re-render one finished job; its EDLs must be identical (no ticks yet).
- 17b: on job `2f9fcea90c97`, `pnpm snip inspect` shows indexed no-speech lines with their tags
  around a known crash, and a discover prompt about 20 % larger. Re-run one talk-heavy job and
  compare its Shorts' lengths with before (no new dead air).
- 17c and 17d: a live cut with no speech around its spike ends as a held Short with hook text. One
  GTA VOD gives a wordless Short whose `[SEEN]` line matches the footage.
- `pnpm eval` has no silent or live case. Say so in PROGRESS after each prompt change.

## Not in this phase
- Whole-VOD motion or scene scans (a weak trigger alone; a link job has no video before design).
- Face-cam reaction before discover (the strongest signal in the research, but there is no video at
  that point for links, and VTuber avatars don't show real expressions).
- HUD template matching (WASTED, BUSTED, wanted stars): the look prompt reads them for looked-at
  candidates; GTA 6 and FiveM HUDs differ.
- CLIP or a local vision model, swapping AST for PANNs, any new dependency.
- Compilations of wordless Shorts.
- Collapsing runs of silent lines (add it if discover prompts grow too large).
- Stretches with game dialogue or Whisper-hallucinated words: they are speech to this design and
  already have indices.
- Counting only spoken sentences toward design's ±30-sentence window (`design.ts:46`): the window
  covers less speech on quiet streams now; watch it.
