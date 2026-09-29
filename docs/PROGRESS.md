# Progress

## Current phase
Phase 3 – from moments to Shorts: built and green (plan: docs/plans/2026-09-28-phase-3-shorts.md). Not committed.

**2026-09-30 ratings of the 18 Shorts:** CaseOh 1 Good / 4 OK, Baelz 3 Good / 2 OK, Calli 2 Good / 1 OK / 1 Bad (earlier round: 01 and 04 Good). No Short felt forced, so the potential threshold is not needed yet. The user sees potential in both niches.
- CaseOh's OKs were framing: gameplay "shots" last up to an hour (no camera cuts), and a game character's face 20+ minutes away made the whole stretch count as the full-screen cam, dropping his facecam. Fixed: only faces within 60 s of the piece count (render v14).
- Calli's avatar sat right of center: her cam box was tightened to the avatar. Baelz 05's centered avatar is in the source stream.
- Captions a little smaller (size 56, outline 3) so they don't steal the focus.
- Still open: two endings felt cut off (Baelz 02, CaseOh 03); a few hooks were "normal".
- The user asked whether to post both niches on one channel; the answer was separate channels (niche audiences), with posting still a later phase.
- Before the commit, the simplifier and a code review ran. Applied:
  - one `renderedShorts` reader shared by the eval and the judge page;
  - Claude failures other than a twice-invalid answer (`SchemaError`) fail the design step, so a rerun retries it instead of caching a Short-less job;
  - one `SENTENCE_END`;
  - captions strip line breaks;
  - loudnorm and WAV format errors carry context;
  - the YouTube host check is anchored;
  - the CLI lists declined Shorts.
- Deferred:
  - ASR chunk edges: a word crossing a 30-minute cut can be split; overlap the chunks by a few seconds;
  - an oEmbed fallback is cached for good: the job keeps no description.

**2026-09-30 (later): 18 Shorts ready to rate.** Kai (IRL) was dropped; the eval set is CaseOh, Baelz and Calli.
- From the user's choices:
  - clean captions: natural case, only the spoken word highlighted, no pop or emphasis colours;
  - the title text only when it adds something (`hookText` may be null);
  - Claude may decline a moment that is not Shorts material (`skip`), and discovery returns fewer, stronger candidates. This round Claude declined none. If Shorts still feel forced, next is a 1–10 Shorts-potential score with a code threshold (≥ 7).
  - captions are hidden for words the transcription is unsure about (wrong English over Japanese speech);
  - VTuber cam boxes are marked `avatar` (always the stream layout); facecam channels look for a full-screen face across the whole shot again (render v13), which fixes CaseOh's Just Chatting flipping to the dashboard.
- Next: the user rates (`node packages/daemon/src/eval.ts judge`); then commit Phase 3.

**2026-09-30: 24 Shorts ready to rate.** The eval set is Kai, CaseOh, Baelz (Yakuza 7) and Calli (Zelda), with cam boxes for CaseOh, Baelz and Calli.
- Changes from the user's ratings:
  - the audio bleep was removed (caption masking kept);
  - stories are finished, up to 45 s;
  - the stream layout: the cam crop stays inside the cam box, side-column layouts center the game, and hidden faces are looked for only within 8 s.
- Robustness:
  - metadata retries a 429, then falls back to YouTube oEmbed when YouTube's bot check blocks yt-dlp;
  - reaping is disabled via `CLAUDE_CODE_DISABLE_BG_SHELL_PRESSURE_REAP=1` (low-memory stops).
- Next: the user rates (`node packages/daemon/src/eval.ts judge`); then commit Phase 3.
- Later:
  - yt-dlp cookies for YouTube's bot check (Phase 7);
  - chunked diarization for long streams;
  - faster shots on 60 fps.

**2026-09-29 ratings of the stream Shorts:**

| Source | Good | OK | Bad |
|---|---|---|---|
| CaseOh (gaming) | 5 | 1 | 0 |
| Kai (IRL) | 0 | 3 | 3 |
| Goggins | 1 | 2 | 6 |
| ASMR | 0 | 2 | 0 |

- Gaming streams win. Focus: gaming streamers and VTubers.
- The eval set is now CaseOh and Kai; an English VTuber VOD from the user is still needed. (The first VTuber link was a Japanese clip compilation by another clipper, so it was not used.)
- Added since:
  - swearing masked in captions and bleeped in the audio;
  - edits must end on a finished sentence, and the Short holds 0.4 s and fades out;
  - a context rule in the design prompt.
- CaseOh and Kai were redesigned and re-rendered (12 Shorts). Next: the user rates them; then commit Phase 3.

**Stopped again 2026-09-29 (low memory, during Ironmouse):** CaseOh finished (6 Shorts).
- Its gaming parts used the fallback layout: the dim top-left facecam was too small for MediaPipe.
- Fixed with a per-channel `cam` box (eval/set.json; later the Sources settings). With a cam box and no large face on screen, the stream layout is used.
- Ironmouse was dropped: the VOD was still live (a 24/7 subathon, now 19 h; older VODs are 43–47 h). The fetch step now refuses live streams (`--match-filter !is_live`).
- Next, when the user asks: `pnpm eval` re-renders CaseOh with its cam box (no Claude calls). Then the user rates. A VTuber with 2–4 h VODs is still needed.
- Speed debt: shots (scdet) took 30 min on a 4.4 h 60 fps stream; sample fewer frames or decode on the GPU.

**Stopped 2026-09-29 (low memory):** Claude Code stopped `pnpm eval` because the PC ran critically low on RAM while it transcribed CaseOh's 4.4 h stream.
- The transcribe step now works in 30-minute chunks (constant memory); verified on Kai's 1 h stream: same words ±1%, faster.
- Done: asr, kaicenat (6 Shorts), huberman-goggins (redesigned). Next: caseoh from transcribe, then ironmouse. Restart only when the user asks.

**Earlier pause:** `pnpm eval` on the stream set (eval/set.json) was stopped during Kai Cenat's download; the partial download resumes.
- asmr-girlfriend is done: 2 Shorts. All its speech is in the first 10 min.
- huberman-goggins has 6 rated Shorts (1 good, 1 ok, 4 bad). Its design reruns because the design prompt changed.
- Remaining: kaicenat-short-stream, caseoh-stream, ironmouse-mouseathon.
- Resume with `pnpm eval`. Then the user rates the Shorts (`pnpm eval judge`); tune on the ratings; commit Phase 3.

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
