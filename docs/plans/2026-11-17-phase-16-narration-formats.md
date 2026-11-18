# Phase 16: Narrated Shorts and new formats

## Context
The GTA channel posts raw streamer moments with captions. YouTube's reused-content policy allows reused footage
when "viewers can tell there's a meaningful difference": it names a rewritten voiceover and "substantive editing"
as allowed. The July 2025 "inauthentic content" rule targets "generic or unoriginal templates giving the
impression of mass production". Goal: every Short carries a narrator, an edited format and visible effort, so
the channel can be monetized and grows.

The idea came from VashuVats/YT_Shorts_Automation, a private Python/Flask app that adapts Snipster ideas (its
NOTICE says so). It voices English over Hindi commentary. We re-implement its ideas here and copy none of its
code. Our feature is different: a narrator over English streamers.

**User decisions (2026-11-17):**
- Narrator over the clip: the stream is ducked under it, and the streamer's best lines stay.
- TTS: **Breeze TTS 2**, run locally through ComfyUI, the same as lasttake (its ADR-0012). It uses a designed
  American narrator voice, with no Indian accent.
- Licence: Breeze's weights and the audio they make are non-commercial only. "Breeze now, licence later":
  mark it with `ponytail:`, then buy a RESONIA licence or swap the engine before the channel earns.
- Formats: narrated single Shorts, suspense reveal, streamer first look, Top 5 ranking, themed streamer montage.
  Also ported: music bed + ducking, hook scorer, trim/nudge in Review, Shorts research.
- Volume: keep the 15e quality bar, and rotate formats so the channel never looks templated.
- Live Shorts (15c/15d) post **unnarrated**. Narration runs in the night window.
- Start now, before 15c. 16a is aimed at launch day (Nov 19). 15c and 15d move after this phase.

**Research (YouTube search on the Windows Chrome + the policy page, 2026-11-17):**
- "Ranking my top 5 GTA moments" Shorts: 61M, 42M, 27M, 19M views. It is the biggest GTA Shorts format
  found. Layout:
  - a fixed title band ("RANKING MY TOP 5 SINGLEPLAYER MOMENTS");
  - a 1–5 list on the left that fills from 5 up as each clip plays, with a short label per slot;
  - a white caption box with one reaction line and an emoji;
  - music.
- Secrets / "you didn't know" Shorts: 14M, 25M, 6M. They use narration and one big word on screen at a time.
  Numbered series ("Hidden Secrets Part 850") sit at ~40K, which shows that templated series die.
- Single GTA RP streamer moments with emoji captions: 7.7M, 12M, 16M. The themed montage "Streamers Who
  Showed Up In GTA 6": 6.3M.
- GTA 6 search this week shows only small channels. Launch week is open ground.
- An extra idea to test: **freeze and guess**. Freeze on the setup, the narrator asks "what happens next?",
  then the payoff plays. It is cheap once 16a and 16d exist.

## How Breeze runs here
- Reuse lasttake's proven pieces (same owner):
  - `C:\NoCodeHere\lasttake\workers\gpu\lasttake_gpu\comfy.py`: stdlib urllib upload, prompt, history, free,
    fetch.
  - `jobs\breeze_speak.py`: the `BreezeTTS2VoiceClone` workflow, int8 hybrid, eager decode, and the reload
    when ComfyUI splits the codec.
  - The ComfyUI start/stop logic in `packages\pipeline\src\adapters\gpu.ts`.
- ComfyUI portable is at `%USERPROFILE%\ComfyUI_windows_portable`. The node pack
  `custom_nodes\ComfyUI-Breeze-TTS-2` and `models\breezetts2` are already installed.
- Snipster starts its own ComfyUI on **port 8388** (lasttake owns 8288), without `--lowvram`:
  - only for the narrate step;
  - stopped afterwards, so WhisperX gets the 6 GB card back.

  The daemon already runs one job at a time.
- No new Python dependency (urllib is stdlib). Add a startup check: "ComfyUI + Breeze found".
- Voice: Breeze has no preset speakers.
  - A one-time run of `BreezeTTS2VoiceDesign` (an instruction like "young American male gaming YouTuber,
    energetic, clear General American accent") makes 4 candidates. The user picks one in Settings.
  - The pick is saved as `<data>/voice/reference.wav` + `reference.txt`.
  - Every line then uses VoiceClone with that reference: stable, and one channel voice.
- Speed: ~46 s of GPU work per 1 s of speech, so 12–20 min per narrated Short.
  - Lines are cached by sha(text + voice + seed), so a re-render never speaks a line again.
  - A failed line is spoken again with the next seed, up to 3 tries (lasttake's rule).
- Disclosure: a designed voice that imitates no real person doesn't need YouTube's synthetic-media flag. Say
  so in the ADR.

## Features (built in order; each ends with `pnpm check` green)

### [x] 16a. Narrated single Shorts (the core; aim: launch day)
- **Script (Claude):** add `narration` to the design output (`packages/shared/src/edl.ts` `EdlIntentSchema`):
  `[{at: wordIndex | "start" | "end", text}]`, 1–4 lines. Lines are anchored to word indices, never
  timestamps (ADR-0004).
  - Rules in `packages/core/src/llm/prompts/design-system.md`, through `/llm-prompt`:
    - a setup line before the moment;
    - only in quiet beats, never over the streamer's punchline;
    - a payoff or call-out at the end;
    - no AI-sounding phrases.
  - Word budget = gap length × 2.7 words/s (Breeze's reference is ~162 wpm), checked in `designSchema`
    (`edl.ts:91-103`).
  - Record a `fixtures/llm/design.*` fixture.
- **Speak (worker):** a `speak` command (`worker/snipster_worker/cli.py` COMMANDS plus the lazy import in
  `_analysis()`; ruff `PLC0415` per-file ignore).
  - Port `comfy.py` + `breeze_speak.py`.
  - Input: the lines JSON. Output: one wav per line, plus `narration.json` with each line's duration and
    word timings. The timings come from aligning each wav with the existing WhisperX align path
    (`asr.py`), language `en`.
- **Narrate step (TS):** `packages/core/src/steps/narrate.ts`, between design and render in
  `pipeline.ts:79-108`.
  - It uses `workerStep` (`steps/analysis.ts:25-40`).
  - It starts and stops ComfyUI around the step: port `gpu.ts`'s logic to
    `packages/core/src/narration/comfy.ts`.
  - Version, params (text, voice reference mtime) and inputs follow `jobs/manifest.ts`.
- **Place (compiler):** each line's anchor word maps to output time, the same way `captionsOf` maps words
  (`edl/compile.ts:116-139`).
  - A line starts after its anchor word ends.
  - A line that would overlap the next is shifted or dropped, with a log warning.
  - The render EDL gets `narration: [{file, start, dur, words}]`.
- **Mix (render):** narration lines are extra inputs, indexed after the audio inputs (`graph.ts:172-180`).
  - `adelay` + `amix` give `[narr]`. The stream is ducked by `sidechaincompress` keyed on `[narr]`
    (~-12 dB, attack 60 ms, release 400 ms).
  - Then `amix` into `finishChains` (`render/audio.ts:101-103`, loudnorm -14). The measure pass
    `loudnessArgs` (`audio.ts:63-72`) must use the same mix.
  - Voice chain: lasttake's `deesser=i=0.4:m=0.5:f=0.5` + `acompressor=threshold=-20dB:ratio=2:attack=5:release=100`.
- **Captions:** while a narration line plays, its words replace the stream's caption words. Same ASS styles
  (`render/captions.ts`).
- **Settings:**
  - "Narrate Shorts" (default on). Live jobs skip narrate.
  - "Narrator voice": design 4 candidates, play them, pick one.
- ADR: Breeze narration via ComfyUI on 8388, and the licence ceiling.
- Tests:
  - placement and overlap (pure);
  - budget validation;
  - the audio graph string;
  - the narrate step through `fakeRunner`;
  - a `heavy` worker test that speaks one line.

### [x] 16b. Music bed + ducking
- `assets/music/` holds user-dropped tracks (YouTube Audio Library or Pixabay are safe). The worker gets a
  `music` command that generates loops in numpy (phonk, lo-fi, synthwave; numpy comes with torch), so there
  are no Content ID claims.
- Render:
  - The track loops, offset by a hash of the Short id.
  - Level = the stream's LUFS − 18 dB.
  - It ducks -12 dB under speech, with a transcript-driven volume expression over the streamer words and
    the narration words. Speech segments are merged when the gap is ≤ 0.5 s, at most 40 of them, with a
    0.25 s ramp.
  - Fades: 0.6 s in, 1.2 s out.
- No two Shorts in a row get the same track.

### [x] 16c. Hook scorer
- Design returns 3 `hookOptions` from different formulas (question, stakes, POV, stat, curiosity, challenge),
  each ≤ 50 chars. Through `/llm-prompt`.
- Pure scorer `packages/core/src/edl/hook-score.ts`. It starts at 50, then:

  | Rule | Points |
  |---|---|
  | 3–6 words | +12 |
  | 2, 7 or 8 words | 0 |
  | any other word count | -15 |
  | ≤ 30 chars | +5 |
  | > 40 chars | -10 |
  | a digit | +10 |
  | "?" | +6 |
  | you / bro | +5 |
  | each power word | +4, max +12 |
  | a spoiler | -10 |
  | generic phrasing | -12 |
  | each AI phrase | -15 |

  The result is clamped to 0–100, and the best option becomes `hookText`.
- Review shows the 3 options. Clicking one sets it and re-renders.

### [x] 16d. Suspense reveal, streamer first look, freeze and guess
- The discover prompt gets a `discovery` kind: a streamer finds a mechanic or detail ("wait, you can do that?").
- Intent gets `format: "single" | "reveal" | "guess"`.
  - **reveal:** a `tease` range (the payoff's words) plays first, blurred, under a narrator line like "You
    won't believe this exists in GTA 6". Then the build-up and the reveal.
  - **guess:** a freeze on the setup's last word with "What happens next?", then the payoff.
- Render: piece-level `blur` (`boxblur=20:2` on that piece's chain in `graph.ts`) and `freeze` (`tpad` clone
  of the last frame for N s). The hook text box shows the tease line.
- First look = a narrated single Short on a discovery moment. No new render code.

### [x] 16e. Top 5 ranking + themed streamer montage (several VODs)
- A **compilation job** (`jobIdFor` with a `comp-` prefix). Its candidates are rendered, judge-passed Shorts
  from the last N days (focus game), across jobs. Today a Short reads one job only (`media/sections.ts:39-47`,
  `render/audio.ts:14-16`).
- One Claude call (`prompts/compile{,-system}.md`) picks either 5 clips with ranks, or a theme with 4–6 clips.
  For each clip it returns:
  - a sub-range (word indices into that clip's own words);
  - a slot label (≤ 20 chars);
  - a reaction caption line;
  - narration lines.
- Each pick renders "clean" through the existing per-job compile + render, with no hook, captions or
  loudnorm. Output: `comp-<id>/parts/NN.mp4`, with its caption words kept.
- A composer graph concats the parts and adds overlays from one ASS file (new styles in `render/captions.ts`):
  - **Ranking:** a title band ("RANKING THE CRAZIEST GTA 6 MOMENTS"), the 1–5 list filling from 5 to 1, and
    the caption box.
  - **Montage:** the streamer's name on each clip.
  - **Both:** narration (16a) and music (16b).
- The daemon makes about one compilation a day when enough candidates exist. The clips stay usable as single
  Shorts.
- ADR: compilation jobs across VODs.

### [x] 16f. Trim and nudge in Review
- Review gets ±1 s controls for the start and the end. Code snaps them to the nearest word boundary and edits
  the intent's first and last range, so the edit stays word-index based. It then re-renders through the
  existing S10 path. Captions and narration anchors follow.

### [x] 16g. Shorts research
- `GET /research?q=&window=&top=` through the existing YouTube client and quota: search.list +
  videos.list + channels.list, ~102 units, cached 30 min.
- Score = 100 × (0.55·pct(momentum) + 0.30·pct(outlier) + 0.15·pct(engagement)), where:
  - momentum = log10(views+1) − 0.75·log10(age_h+2);
  - outlier = log10(min(views / channel average, 1000) + 0.1);
  - engagement = (likes + 3·comments + 40) / (views + 1000).
- Only Shorts are kept: ≤ 180 s, and `/shorts/<id>` must not redirect.
- An app screen lists the results with links, for picking topics and themes.

### [x] 16h. Format rotation
- Settings › Automation gets "Format mix". Example per day: singles, 1 reveal or guess, 1 ranking or montage.
- The scheduler never posts two Shorts of the same format in a row.
- The narration prompt gets the last 10 posted narration openers, plus a "vary your openings" rule.

## Verification
- `pnpm check` green after each feature, then the `simplifier` subagent.
- Unit tests:
  - narration placement and overlap;
  - word budget;
  - audio graph strings (duck, music, narration);
  - hook scorer cases;
  - trim snapping;
  - research score;
  - ranking ASS slot timing.
- 16a:
  - Pick a narrator voice in Settings.
  - Re-run one finished GTA job (`pnpm snip inspect <job>` for the log and files).
  - Watch the Short:
    - narration lands in quiet beats;
    - the stream ducks under it;
    - captions switch to the narration words;
    - loudness is -14 LUFS (ffmpeg `ebur128`).
  - The log shows ComfyUI stopped before the next WhisperX job.
- 16d: one reveal Short and one guess Short from a GTA VOD.
- 16e: one ranking from ≥ 5 judged Shorts across 2+ VODs.

## Not in this phase
- Kokoro or any second TTS engine (a swap once the licence is decided).
- Kill feed (COD only), the comment manager, Demucs stem separation (a narrator doesn't need it).
- "Trailer vs real game" (needs trailer footage as a source).
