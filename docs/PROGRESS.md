# Progress

## Current phase
Phase 2 – Moment engine + eval (not started). Phase 1 is committed; its real-footage check is still open (see Next task).

## Next task
1. After the terminal restart, `pnpm snip checks` must be all green (Deno, HF_TOKEN).
2. Run one real episode through Phase 1 (`pnpm snip run <youtube url>`, using the repo-root yt-dlp.exe).
3. Check diarization (community-1), face tracks and speakers.json; fix what shows up.
4. Plan Phase 2 with /plan-feature.

## Phase checklist
- [x] Dev environment (docs/dev-environment-plan.md)
- [x] Product plan adapted (docs/product-plan.md, ADR-0004..0006)
- [x] Phase 0 – Scaffold: schemas, SQLite, runLlm, startup checks, step runner + cache, daemon API, app status screen
- [x] Phase 1 – Media analysis (real-footage check pending): S1–S4 (fetch, audio, transcribe + diarize, shots, faces, speaker map, audio events, signals)
- [ ] Phase 2 – Moment engine + eval: S5–S7, eval harness against official clips, `pnpm eval`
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
