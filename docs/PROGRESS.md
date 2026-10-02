# Progress

## Current phase
Phase 6 – the app (plan: docs/plans/2026-10-02-phase-6-app.md). Done. Next: Phase 7 (plan it with /plan-feature). First check after the commit: run the xQc VOD again in the app.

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
- **Disk cleanup (user's choice, brought forward from Phase 9):**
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
  - Keep a ledger that resets at midnight Pacific; at about 1,600 units per upload, that's ~6 uploads a day per project.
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
- 2026-10-02: Phase 5 committed (1c55fca). Phase 6 built test-first: the daemon job runner, sources, decisions, settings, SSE, and six app screens.
- 2026-10-02: Phase 6 done.
  - The first real job (xQc, 3 h) ran end to end in the app.
  - It led to the Queue's progress, time left and live log; Retry; renaming the download instead of copying it; below-normal priority; the saved Hugging Face login; and the facecam found per piece.
