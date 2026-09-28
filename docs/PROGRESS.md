# Progress

## Current phase
Phase 3 – from moments to Shorts (not started). Phase 2 is done; its eval baseline is below.

## Next task
1. Research what makes clip Shorts perform: hooks, length, structure, retention, clip-friendly niches. The findings go in docs/research/.
2. Re-plan Phase 3 around the user's feedback (2026-09-28): a Short is a ≤30 s hook-first edit made from the best parts of a moment, not a straight cut.
   - hook mining;
   - montage of up to ~5 segments;
   - 15–35 s target;
   - silence and filler removal.
3. The user picks a clip-friendly niche and new eval videos. Phase 3 rates **rendered Shorts** in the judge page, not raw moments.
4. The user's terminal needs `mise activate pwsh` in $PROFILE (pnpm 12.6.0 self-switch is broken there).

## Phase checklist
- [x] Dev environment (docs/dev-environment-plan.md)
- [x] Product plan adapted (docs/product-plan.md, ADR-0004..0006)
- [x] Phase 0 – Scaffold: schemas, SQLite, runLlm, startup checks, step runner + cache, daemon API, app status screen
- [x] Phase 1 – Media analysis: S1–S4 (fetch, audio, transcribe + diarize, shots, faces, speaker map, audio events, signals)
- [x] Phase 2 – Moment engine + eval: S5–S7, `pnpm eval` + `pnpm eval judge` (your ratings; official Shorts optional)
- [ ] Phase 3 – EDL + renderer: EDL intent, compiler, validator, reframe, captions, ffmpeg render, S8 (first clips)
- [ ] Phase 4 – Style profile: reference analyzer, profile used by S8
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
