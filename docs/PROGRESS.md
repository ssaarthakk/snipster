# Progress

## Current phase
Phase 4 – niche style profiles (plan: docs/plans/2026-09-30-phase-4-style-profile.md, ADR-0007). Done, ready to commit.

There are two channels, each covering many creators: **streamers** (famous Twitch/Kick streamers) and **vtubers** (famous VTubers).

**2026-09-30: built and green.**
- `pnpm snip style <niche>` builds `styles/<niche>.profile.json` from `styles/<niche>.json`:
  - it lists clip channels' latest Shorts;
  - it takes the 4 most-viewed per channel;
  - it downloads, transcribes and cut-detects each one (cached mini jobs);
  - it measures pacing (p25/median/p75);
  - one Claude call describes moment types, hook and title patterns, notes, and 3 examples.
- The design step gets a style block. With a profile, the `shorts` discovery pass becomes a niche lens. `pnpm snip run <url> --style <niche>`; eval videos have `style` in eval/set.json.
- Captions, zooms and code bounds are unchanged (your Phase 3 choices).
- Findings while building:
  - yt-dlp returns nothing from YouTube's Shorts search filter for most queries, so the sources are channel `/shorts` tabs. The channels were found with YouTube's channel search and scored by median views of their latest 100 Shorts.
  - YouTube's bot check now blocks yt-dlp's default clients on this connection. Fetch retries with the mobile web client (360×640 for Shorts, which is fine for analysis).
- **Profiles built:**
  - streamers: 32 Shorts from 8 channels. Two modes work: 8–27 s single beats, and 45–140 s stories.
  - vtubers: 28 Shorts from 7 channels. Chat reads, persona slips and collab confusion; 20–45 s.
  - The style block keeps the niche's length within the design rules (15–45 s).
- **18 Shorts rendered with the profiles**, ready to rate. The titles follow the niche patterns (for example "CaseOh Finally Sold His $4,500 Card 😭💀"). All 6 CaseOh titles end in 😭💀; check whether that feels repetitive.
- **Ratings with the profiles: 14 Good / 3 OK / 1 Bad of 18** (Phase 3: 6 Good of 14).
  - CaseOh 6 Good; Baelz 3 Good / 2 OK / 1 Bad; Calli 5 Good / 1 OK.
  - The hooks and stories landed. What's left is framing and endings.
- **Fixes from those ratings** (render v16):
  - Baelz moves her avatar out of its corner for cutscenes and menus (Baelz 03, 04), which left an empty patch of game in the cam panel.
    - Face detection doesn't see anime faces, so the render step now compares the cam box's colours with the avatar's usual look: the most typical of 30 frames sampled across the stream.
    - A Short whose median piece distance exceeds 0.95 is skipped. Measured: 0.2–0.75 in place, 1.1–1.4 moved.
    - The user asked to drop such Shorts. Following the avatar to its new place could come later.
  - CaseOh's webcam frames him low, and the cam crop took the top of the box, clipping his chin. His cam box is now tightened to y 0.14–0.39.
  - Design prompt:
    - a question to chat is a setup, so include the reaction (Calli 06);
    - a story that trails off ("Kind of strange.") ends on its punchline (Baelz 02).
- **Final ratings after the fixes: 15 Good / 1 OK / 0 Bad of 16**, with Baelz 03 and 04 skipped by the avatar check.
  - The one OK is Baelz 02, not re-rated; its ending still stops on "Kind of strange.".
  - Calli 06 now keeps the reaction after the question, and CaseOh's face sits fully in the cam panel.
  - User verdict: "good and can be viral shorts material for sure". Posting starts once the pipeline is finalized.
- Open, minor: Baelz 05 could use a catchier title; every CaseOh title ends in 😭💀.
- Phase 4 is done. Next: commit with `/commit`, then Phase 5 (review + judge) when the user asks.

**Eval expansion (only if needed):** the eval stays CaseOh, Baelz and Calli. If the user reports a problem a wider eval would catch (for example a creator only the profile has seen, or Shorts that overfit to CaseOh or Hololive habits), add 1–2 creators per niche. Candidates: a Kai Cenat or Jynxzi VOD, and an Ironmouse or Kobo VOD (finished, 2–4 h).

**Posting rules to respect in Phase 7** (hololivepro.com/en/terms):
- credit the source URL and title at the top of the description;
- upload only after the VOD is public;
- no Content ID.

Other agencies and streamers have their own rules; check them per creator.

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
- [ ] Phase 5 – Review + judge: contact sheets, S10 patch loop, S11 judge, hold queue
- [ ] Phase 6 – App UI: home, queue, clips, sources, settings, startup checks
- [ ] Phase 7 – YouTube + daemon autonomy: OAuth, uploads, quota, RSS, nightly window, tray, notifications
- [ ] Phase 8 – Learning loop: analytics, weekly style updates, rollback, stats
- [ ] Phase 9 – Hardening: failure-table tests, disk policy, start at login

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
