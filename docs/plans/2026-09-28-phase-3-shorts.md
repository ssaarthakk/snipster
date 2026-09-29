# Phase 3 – from moments to finished Shorts

## Context
In the Phase 2 eval you rated 79 raw moments: 3 Good, 20 OK, 56 Bad, with a top-8 quality of 18%. Your verdict was that the moments are good raw material, but a 40–60 s straight cut is "just a clip from the video". The research (docs/research/2026-09-28-viral-clips.md) agrees:
- viewers decide within about 2 s;
- the standard technique is a **cold open** on the punchiest line, then the setup;
- Shorts under 30 s average about 65% viewed, against about 50% for 30–60 s;
- dead air and filler are cut, and something changes on screen every 2–4 s.

Phase 3 turns each top-ranked moment into a **finished vertical Short**: 15–35 s, hook first, tight jump cuts, captions, and hook text on screen. The eval then rates *finished Shorts*.

Your target content (IRL / Just Chatting streams, comedy podcasts, VTubers, finance) adds three needs:
- **4–10 h streams:** discovery must split transcripts over about 2.5 h. A 2.6 h episode is already about 137K tokens.
- **Stream layouts:** a small facecam in a corner plus gameplay or content needs its own vertical layout.
- **Twitch:** yt-dlp already downloads Twitch VODs, so pasting a `twitch.tv/videos/…` URL should work now. Phase 3 verifies it. Watching Twitch channels automatically belongs with the other source monitoring in Phase 7. VODs expire (7–60 days), so the daemon must fetch them promptly.

## Design (reuses Phase 1–2; no new npm/Python dependencies)
New steps after `rank` in `packages/core/src/pipeline.ts` (`pipelineSteps`), each cached like the others:

| Step | What | Output |
|---|---|---|
| `design` [C] | One Claude call for each of the top 6 ranked moments. Input: the moment's words ±30 sentences (with word indices, from `tagger`), the analysis tags and the research rules. Claude writes an **EDL intent** | `shorts/NN.intent.json` |
| `compile` | pure: intent → render EDL (times, cuts, crops, captions) | `shorts/NN.edl.json` |
| `render` | ffmpeg from the render EDL | `shorts/NN.mp4` + `NN.jpg` |

**EDL intent** (`shared/src/edl.ts`; word indices only, per ADR-0004):
- `hook`: an optional word range, the cold open (≤ 3.5 s), taken from inside the moment;
- `segments`: 1–5 in-order word ranges (the body);
- `hookText`: ≤ 8 words, shown for the first ~3 s;
- `emphasis`: word indices to highlight in the captions;
- `keepPauses`: word indices whose preceding pause is kept (a beat before the key line);
- `meta`: title, description, hashtags;
- `thumbnailWord`, `why`.

Built per moment, like `discoverSchema`, so the Zod refinements check index bounds, order, hook ≤ 3.5 s and total length 15–60 s using real word times. A violation then goes through `runLlm`'s existing repair retry (`packages/core/src/llm/index.ts`). Shot overrides, zooms and SFX are left out (YAGNI) because code decides them.

**Compiler** (`core/src/edl/compile.ts`, pure):
1. Cuts fall in the gap between words and snap to the 30 fps grid.
2. Inside segments, pauses over 0.3 s become 0.1 s (jump cuts), except before `keepPauses` words. "um / uh / erm" that stand alone between pauses are dropped.
3. It builds the source→output time map and caption words in output time.
4. It checks total length (target 15–35 s, hard 12–60).

**Reframe** (`core/src/edl/reframe.ts`, pure, product-plan §9), per output piece:
- `single`: crop around the speaking face;
- `split`: the two faces that alternate, stacked;
- `wide`: two nearby faces in one crop;
- `stream` (new): detected per job when a small face (< 4% of the frame) stays in the same corner in most shots. The content goes on top and the facecam crop on the bottom;
- `fallback`: the full frame over a blurred copy. This covers no faces, screens, and for now VTuber avatars.
- A **punch-in** alternates the crop scale 1.0 ↔ 1.1 at each jump cut within a shot, and on emphasis words. This hides cuts and gives the visual change every 2–4 s.

Before reframe relies on the speaker map, fix `mapSpeakers` (`core/src/analysis/speakers.ts`): confidence must need contrast, so a shot with only one speaker gets a low-confidence mapping, not 1.0.

**Render** (`core/src/render/{graph,captions,audio}.ts`: pure ffmpeg args builders, following `previewArgs` in `steps/previews.ts`):
- per piece, trim + crop/stack/blur → concat to 1080×1920 at 30 fps;
- audio: the same cuts from `audio_48k.wav`, a 5–10 ms `afade` on each piece, concat, then two-pass `loudnorm` to −14 LUFS;
- captions: ASS written by code with 2–3 words per line, the current word highlighted with a pop (`\t` scale), emphasis in colour, and hook text at the top. It stays in the safe zone and moves away from face boxes. Burned in with `ass=` using `cwd` = the job folder;
- NVENC with a libx264 fallback (reuse the pattern in `steps/fetch.ts`), and a thumbnail at `thumbnailWord`;
- font: one bundled OFL font (Anton or Montserrat ExtraBold) in `assets/fonts/`. This is a font file, not a code dependency; I'll confirm the pick with you.

**Long streams:** in `steps/discover.ts`, a transcript over about 2.5 h is split into ~2 h chunks with a 10-minute overlap. Each lens runs per chunk, and the existing `mergeCandidates` removes duplicates across chunks.

**Speed for long videos:** AST runs in fp16 on the GPU (`worker/src/snipster_worker/audio_events.py`), about 2–3× faster.

**Prompts:** `llm/prompts/design-system.md` and `design.md`, which spell out the research rules (hook within 3 s = a claim, question or stakes; one tight moment, with 2–3 parts only when the payoff is far away; end on the payoff or a loop line). The discover prompts gain "prefer conflict, strong opinions, emotional peaks; down-rank tutorials and screen recordings".

**Eval:**
- The judge page gets a Shorts tab: vertical players plus Good/OK/Bad. Ratings go to `eval/judgments/<id>.shorts.json`, keyed by time span like today (reuse `rate`/`ratingFor` in `core/src/eval/judged.ts`).
- The report adds Short quality: average rating, % Good, and ranking agreement over the finished Shorts.
- `previews` stays for raw moments.
- `pnpm snip run <url>` now ends with rendered Shorts.

## Files
- **Existing:**
  - `core/src/pipeline.ts`, `core/src/steps/discover.ts` (chunking), `core/src/analysis/speakers.ts`
  - `core/src/eval/{evaluate,report}.ts`, `daemon/src/{eval,judge,cli}.ts`, `daemon/src/judge.html`
  - `worker/.../audio_events.py`, discover prompts
  - product-plan §5/§6/§9, ADR-0004 amendment (intent fields changed: hook + keepPauses; auto zooms)
- **New:**
  - `shared/src/edl.ts`
  - `core/src/edl/{compile,reframe,validate}.ts`, `core/src/render/{graph,captions,audio}.ts`
  - `core/src/steps/{design,render}.ts`, `llm/prompts/design*.md`
  - tests next to each file, and `assets/fonts/`

## Tests
- **Compile:**
  - word ranges → frame-snapped cuts;
  - pause tightening and `keepPauses`;
  - dropping a lone filler;
  - the hook plays first;
  - the output time map;
  - caption remap;
  - the length checks.
- **Reframe:** each layout from face/shot fixtures, stream-layout detection, a stable crop, the 1.2 s minimum shot, punch-in alternation.
- **Speakers:** a shot with only one speaker gives low confidence.
- **Captions:** ASS text (lines, highlight, emphasis, safe zone avoiding a face box).
- **Graph and audio:** the args arrays.
- **Design:** the step replays a recorded intent (fixtures/llm/design.*.json), and an over-long intent triggers a repair.
- **Chunking:** a 5 h transcript gives overlapping chunks, and merge dedupes across them.
- **Render smoke test (marked heavy):** render a render EDL on a clip generated at test time with ffmpeg `lavfi` (no new fixture mp4), and check duration, 1080×1920, 30 fps and an audio stream.

## Out of scope
- the VTuber avatar layout (fallback until the eval shows it matters);
- the chat-replay signal (chat spikes are a strong highlight signal for streams: a later phase);
- automatic Twitch/YouTube channel monitoring (Phase 7);
- the style profile from reference clips (Phase 4);
- visual self-review and the judge (Phase 5);
- SFX and music;
- translation of non-English streams.

## Verification
1. `pnpm check` is green, including the new unit tests and the render smoke test.
2. `pnpm snip run <twitch VOD url>` downloads a Twitch VOD (checks Twitch through yt-dlp) and produces Shorts.
3. `pnpm eval` on 3–5 videos you choose (streamers / comedy podcasts; Goggins can stay) gives about 6 Shorts per video. You rate them with `pnpm eval judge`.
4. **Success bar:** clearly above the Phase 2 baseline, meaning most Shorts are rated OK or better and the top 3 per video are mostly Good. We compare to eval/reports/2026-09-28T1717.md, and prompts are tuned on these ratings before the commit.
5. Claude usage: about 6 design calls per video on top of Phase 2's ~11.
