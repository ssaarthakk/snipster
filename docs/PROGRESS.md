# Progress

## Current phase
Phase 5 – visual review and final judge (plan: docs/plans/2026-09-30-phase-5-review-judge.md). Done, ready to commit.

**Claude usage per video, measured 2026-09-30 from the eval logs:** about 24 calls, ~1 M tokens read and ~50 K written. At API prices on Opus that's about $6–8. About 75% of it is the three discovery passes, which each read the whole transcript. Phase 5 adds an estimated ~12–18 smaller calls, about +150–250 K tokens.

**Token cuts:**
1. **Done:**
   - The system prompt is sent as a file and is cached across calls (ADR-0005 amendment).
   - Discovery now puts the video info and transcript in the system prompt and only the lens in the prompt, so passes 2 and 3 read the transcript from the cache.
   - Measure the saving in the next eval's logs.
2. **Later (user's call):** Sonnet for discovery, rank and review; Opus stays for design and judge.
3. **Later (user's call):** one discovery call with all three lenses. This is a quality risk, so the eval has to check it.

**Built (2026-09-30), green:**
- review images (contact sheet, first frame, 4 caption frames);
- the S10 review step (pass / fix / drop, ≤ 2 rounds, fixes in `NN.fix.json`, re-rendered through the shared `shortRenderer`);
- the S11 judge (6-item rubric; code verdict: post if all ≥ 4, hold if the average is ≥ 3.5, otherwise reject; at most 4 posts per video);
- "Judge vs your ratings" in the eval report;
- verdicts on the judge page (after you rate) and in `pnpm snip run`.

**Trial on the rated Phase 4 Shorts:**
- The review caught real problems: CaseOh slumping out of the frame at the end of 04, and an empty facecam panel in 02. Both were fixed and re-rendered.
- **Calibration was off.** Of the 13 Shorts you rated Good, the judge posted 1, held 6 and rejected 6. The review also dropped Calli 04, which you rated Good.
- The cause: they scored the source's look (a dark webcam, a static menu behind a story, gameplay) and ordinary hooks.
- Both prompts now state what is normal for stream clips and score only what the edit controls.
- **Re-run with the recalibrated prompts (2026-10-01).** Of the 13 Shorts you rated Good, the judge posted 6, held 7 and rejected 0. Your OK one was rejected (3.33). The review no longer drops Calli 04.
- **Thresholds set from that:**
  - post: average ≥ 3.8 and no item below 3;
  - hold: average ≥ 3.25;
  - reject: otherwise.
- **Full eval (eval/reports/2026-10-01T1557.md), with new moments because discovery re-ran:**
  - Verdicts: 9 post, 5 hold, 1 reject of 15 judged; Baelz 04 was skipped by the avatar check.
  - Two moments you rated Bad in earlier rounds (Baelz hostess, Calli Elgato) were held at 3.33, not posted.
  - Bad posted: 0. Good rejected: 0.
  - Many ratings in that report are inherited from older edits of the same moments.
- **Discovery cache saving (measured):** discovery cost per video fell from $5.28 / $4.61 / $6.42 to $2.58 / $2.06 / $2.82 (API prices), about −55%. Even with review and judge added (~36 calls), a whole video now costs less than in Phase 4: $5.91 / $5.12 / $6.15, against $6.94 / $6.17 / $8.09.
- **The user's fresh ratings (2026-10-01):**
  - CaseOh 6 Good; Baelz 1 Good / 3 OK / 1 Bad; Calli 4 Good / 2 OK.
  - Judge vs user: 10 of 17 agree, 0 Bad posted, 0 Good rejected.
  - Several notes say "Storyline might not be hooking"; the judge's lowest item is also usually the hook.
- **The user's point:** the user's ratings and Claude's are both guesses, so calibrating one on the other proves little.
  - The judge is now measured against real audiences: `pnpm snip benchmark <niche>` (plan amendment). Per clip channel it takes the 4 most- and 4 least-viewed settled Shorts, judges them blind, and reports how often the judge prefers the Short with more views (50% = chance), per rubric item too.
  - The judge page keeps showing the verdict after rating (user's choice).
- **Streamers benchmark (eval/benchmarks/streamers-2026-10-01T1735.md):**
  - The rubric judge preferred the hit in only **57%** of 128 within-channel hit/flop pairs (50% = chance). Payoff 60%, hook 50%.
  - It rejected 16 of 32 real hits (absurd meme loops, a freestyle without captions).
  - Conclusion: Claude can't predict views from content here.
- **Decision (user): the judge is a safety gate.**
  - It lists concrete failures: framing, ending, captions, a misleading title, no context.
  - No failures means post (ranking order, at most 4 per video). Any failure means hold with the reasons.
- **Gate vs the user's ratings:** 15 of 17 agree, 0 Bad passed. The 2 Shorts it flagged that the user liked:
  - Baelz 03 ends on "Let's do it" before the chair attack;
  - Calli 01's tight avatar crop loses her face for seconds.
- **Gate on the streamers benchmark (eval/benchmarks/streamers-2026-10-01T1807.md):**
  - It held 4 of 32 hits (13%) and 6 of 32 flops (19%) among real published Shorts.
  - Every hold names a real flaw: an empty chair for the last 20 s, a title promising a skin that never appears, captions frozen for 37 s, a Short ending mid-sentence on a loading screen.
  - A hold only means the user decides, so this rate is acceptable.
- **Phase 5 done.** Next: commit it with `/commit`.
- **Optional later:**
  - the vtubers benchmark (`pnpm snip benchmark vtubers`);
  - re-run benchmarks after prompt changes;
  - the Calli avatar crop is too tight (the gate flags it).

**Follow-ups:**
- In CaseOh's desktop segments (his whole screen with the webcam overlaid), the full-height crop shows the browser bar at the top and the Windows taskbar at the bottom.
- The Calli avatar crop cuts off the top of her head.

Phase 4 notes are in the log below.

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
- [x] Phase 5 – Review + judge: contact sheets, S10 patch loop, S11 judge as a safety gate (audience benchmark), hold queue data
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
