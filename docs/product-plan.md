# Snipster: Autonomous AI Clipping App (Product Plan)

A personal desktop app and background service. It:
- watches the sources you choose,
- finds the best moments in new videos and podcasts,
- edits them into polished vertical Shorts,
- checks its own work,
- posts the clips to YouTube,
- learns from how they perform.

Once you trust it, it runs with no human in the loop.

**Only cost:** your Anthropic subscription. Everything else is free, open source, and runs on your machine.

**Quality over tokens:** Claude is used generously wherever it improves the result: several independent passes, tournaments, visual review loops, and top models for judgment calls.

**Quality target:** match or beat Kestroll's clipping agent. Kestroll finds moments, reframes, captions, tracks speakers, removes dead air and syncs multiple cameras. Snipster matches those and adds three things:
- automated visual QA with a strict judge,
- an objective eval against creators' own official clips,
- a feedback loop tuned to your audience.

> Adapted from the original "Clipper" plan (2026-09-26) to fit this repo's rules and current tool versions.
> Why things changed: [ADR-0004](decisions/0004-edl-intent-word-indices.md) (EDL + reframing),
> [ADR-0005](decisions/0005-claude-cli-invocation.md) (Claude calls), [ADR-0006](decisions/0006-media-ml-stack.md) (media/ML stack).

---

## TL;DR

- **What it does:**
  1. You paste a link, or it watches channels you've allowed.
  2. It produces 3–5 finished, captioned vertical clips per episode.
  3. It reviews them visually and posts the ones that pass.
  4. It pulls their YouTube stats back and improves its taste every week.
- **Architecture:**
  - A **daemon** owns the database, the job queue and all pipeline work. It uses **`packages/core`** for the orchestration steps, Claude calls, render commands and DB access.
  - The **Electron app** is a client of the daemon.
  - A **Python worker** does media analysis: transcription, speakers, faces, audio events.
- **Claude's role: judgment only.**
  - It finds moments in 3 independent passes and ranks them in a pairwise tournament.
  - It designs each edit as an **EDL intent** keyed by word indices, and reviews rendered frames.
  - It gives the final post/hold/reject verdict, and relearns your channel's style from analytics every week.
  - Code turns word indices into exact times and computes the reframing. Claude never does timestamp arithmetic or crop geometry.
- **Local tools do the heavy work:** yt-dlp (+ Deno), WhisperX (faster-whisper + pyannote community-1), MediaPipe Tasks, an AudioSet classifier (AST), ffmpeg (including scene detection).
- **Safety rails for no-human mode:**
  - Sources must be marked "allowed".
  - Uncertain clips go to a **hold queue** instead of being posted.
  - Every step is cached and resumable.
  - Hitting a Claude usage limit pauses the queue instead of breaking it.
- **Auth:** the official `claude` CLI logged into your own account (personal use). All Claude calls go through one module.
- **Build:** 10 phases (0–9), one commit each. The first postable clips arrive after Phase 3.

---

## 1. Goals, non-goals, and honest limits

**Goals**
- Kestroll-level (or better) clipping for talk content: podcasts, interviews, panels, talking-head videos.
- Fully autonomous: source detection → clips → QA → upload → analytics → learning.
- Zero cost beyond the Anthropic subscription.
- Every decision is explainable: each clip stores *why* it was picked and why it was edited that way.

**Non-goals**
- AI-generated B-roll or footage.
- Multi-user use, selling or sharing (that needs API-key mode, see §15).
- Cinematic content, sports, gameplay.
- Multi-camera/multi-mic sync of raw recordings. Add it only if you start recording your own shows.
- Packaged installers. Snipster runs from the repo.

**Honest limits**
- No pipeline is foolproof. This one is built to **fail safe**: when unsure, it holds a clip instead of posting it.
- Claude reads transcripts and still images, not video. Detectors and contact sheets cover most visual moments, but not all.
- Virality depends more on the moment and the speaker than on the edit. Good editing raises the floor; the feedback loop raises the ceiling over weeks.
- **Platform policy is the biggest risk to a no-human channel.**
  - YouTube's "inauthentic content" policy (renamed from "repetitious content" in July 2025, enforced in a wave in January 2026) targets templated, mass-produced channels.
  - A channel of other creators' clips is often refused monetization, even with permission.
  - §16 lists the mitigations.
- Target hardware is an RTX 4050 Laptop GPU (6 GB VRAM) with 16 GB RAM. Models run one at a time. An hour-long episode takes tens of minutes, so autonomous mode runs overnight.

---

## 2. Auth and usage rules

- The app spawns the official `claude` binary (native `claude.exe`), installed and logged in once with your Pro/Max account.
- **Remove `ANTHROPIC_API_KEY` from every spawned environment.** If it's set, Claude Code bills the API instead of your plan.
- Startup check: `claude --version` and `claude auth status` (exit 0 = logged in). If either fails, the daemon pauses Claude steps and notifies you.
  - Optional: run `claude setup-token` for a one-year subscription token, so that an expired interactive login doesn't stop overnight runs.
- **Personal use only.** The docs support subscriptions for scripts, but usage limits apply and the rules have changed several times. Keep volume personal: a few episodes a day. The UI shows Claude calls per day.
- **Usage-limit handling:** a rate-limit or billing signal from Claude (§7) sets the step to `waiting_for_quota` and pauses all Claude steps. The daemon retries later (default: every 30 minutes). Local steps keep running.

---

## 3. The free stack

| Job | Tool | Where |
|---|---|---|
| Desktop UI | Electron + React + Vite + Tailwind | `packages/app` |
| Orchestrator, scheduler, DB | Node 24, **`node:sqlite`**, `child_process` via `core/src/proc.ts`, `setTimeout` scheduling | `packages/core`, `packages/daemon` |
| Download | **yt-dlp** + **Deno** (JS runtime yt-dlp needs for YouTube); `yt-dlp -U` on failure | system (winget) |
| New-episode detection | YouTube channel **RSS feeds** (no API quota) | core |
| Transcription + word timing | **WhisperX** (faster-whisper `large-v3-turbo` + wav2vec2 alignment + VAD) | worker |
| Speaker diarization | **pyannote `speaker-diarization-community-1`** (CC-BY-4.0, free HF token) | worker |
| Camera-cut detection | ffmpeg **`scdet`** filter | core |
| Faces, landmarks, expressions | **MediaPipe Tasks `FaceLandmarker`** (52 blendshapes) | worker |
| Speaker → face mapping | Diarization × mouth-blendshape activity (v1); LR-ASD only if the eval demands it | worker |
| Audio events (laughter, applause, music) | **AST** AudioSet classifier via transformers (already a WhisperX dependency) | worker |
| Noise removal | ffmpeg `afftdn` / `arnndn`, **only when the measured noise floor is high** | ffmpeg |
| Cutting, compositing, encode, captions | system **ffmpeg 8** (libass, NVENC; libx264 fallback) + **ASS** subtitles | ffmpeg |
| Fonts, SFX | Google Fonts, CC0 sounds (bundled in `assets/`) | — |
| Upload + stats | **YouTube Data API v3** + **YouTube Analytics API** | core |
| Python env | **uv**; torch cu128 from an explicit uv index; ML deps in an optional `ml` group | worker |
| Judgment | **Claude Code CLI** (`claude -p`) | core |

Check licences before relying on each tool. All of these are free for personal use; LR-ASD has no licence file, so it's personal use only.
There are no new npm dependencies through Phase 5. Python ML dependencies are approved in one batch per phase via /add-dependency.

---

## 4. Architecture

```
  packages/app (Electron) ──HTTP+SSE, 127.0.0.1, token──► packages/daemon ──imports──► packages/core
  paste link, queue, clips,                               owns SQLite + job queue     steps, llm, edl,
  sources, stats, settings                                RSS, nightly window,        render, youtube, db
                                                          uploads, analytics                │ spawns (proc.ts)
                                                                                           ▼
                                               claude -p · yt-dlp · ffmpeg · worker (JSON lines on stdout)
```

- **The daemon is the only process that runs jobs or writes the DB** (ADR-0001). It runs under the mise-pinned Node, not Electron.
  - It serves a small local HTTP API plus an SSE progress stream on `127.0.0.1`. A random token lives in the app-data dir.
  - The app's main process starts the daemon if it isn't running and proxies the API to the renderer through the preload bridge.
- A CLI (`pnpm snip <url|file>`) runs a job through the same daemon code path, for development and debugging.
- **Why this split:** Node owns orchestration and everything that changes often (prompts, EDLs, rendering). Python only does ML analysis. ffmpeg renders from the EDL, so rendering is deterministic.

### Repo layout (additions to the current monorepo)

```
packages/shared/src/     job.ts, worker-line.ts, transcript.ts, analysis.ts, edl.ts, style.ts, settings.ts (Zod)
packages/core/src/
  jobs/                  state machine, step runner, manifest cache
  steps/                 one file per pipeline step (fetch.ts, audio.ts, …, publish.ts)
  llm/                   index.ts (runLlm), claude-cli.ts, prompts/, replay.ts (fixture replay for tests)
  edl/                   compile.ts (intent → render EDL), validate.ts, reframe.ts, filler.ts
  render/                graph.ts (ffmpeg filter graphs), captions.ts (ASS), audio.ts, sheets.ts
  youtube/               oauth.ts, upload.ts, analytics.ts, quota.ts
  sources/               rss.ts, allow-list
  db/                    schema.sql, migrations, queries
  checks/                startup checks
packages/daemon/src/     main.ts (service), api.ts (HTTP+SSE), scheduler.ts, cli.ts (pnpm snip)
packages/app/src/        main (daemon client + tray), preload (typed bridge), renderer (screens)
worker/src/snipster_worker/
  cli.py                 subcommands: transcribe | shots | faces | speakers | audio-events | signals | reference
  transcribe.py  shots.py  faces.py  speaker_map.py  audio_events.py  signals.py  reference.py
assets/fonts/  assets/sfx/
styles/                  niche style sources + profiles (reference Shorts stay in the local jobs folder)
eval/                    eval set definition + reports
fixtures/                short test media (your own content, LFS), llm/ and youtube/ replays
```

### Data

**SQLite tables (simplified):**

| Table | Key fields |
|---|---|
| `sources` | id, type (channel/rss/manual), url, **allowed** (bool), rights_note, niche_note |
| `jobs` | id, source_id, url, status, created_at, step_states (JSON) |
| `clips` | id, job_id, edl_intent (JSON), edl (JSON), status (rendered / held / queued / posted / rejected), scores (JSON), reasons |
| `posts` | clip_id, youtube_id, published_at, title |
| `stats` | youtube_id, captured_at, views, avg_view_pct, likes, subs_gained |
| `style_versions` | id, created_at, profile (JSON), prompt_examples (JSON) |
| `llm_calls` | id, job_id, step, model, started_at, duration_ms, outcome, usage (JSON) |
| `quota_ledger` | day, uploads_used, units_used |

**Job folder (artifacts + cache):**

```
jobs/<jobId>/
├─ source.mp4                # CFR 30 fps mezzanine if the source was VFR
├─ audio.wav (16 kHz mono)   audio_48k.wav (denoised only if needed)
├─ transcript.json           # sentences + words (global word indices), speakers, confidence
├─ shots.json  faces.json  speakers.json  audio_events.json  signals.json
├─ candidates/pass{1,2,3}.json   merged.json   ranking.json
├─ edl/NN.intent.json        # Claude's plan (word indices)
├─ edl/NN.json               # compiled render EDL (times)
├─ review/NN-round{1,2}/     # contact sheet, caption frames, hook frame, verdict JSON
├─ clips/NN.mp4  NN.jpg  NN.meta.json
├─ manifests/<step>.json     # input hashes + params + step version + prompt hash
└─ logs/                     # raw claude streams, worker logs
```

**Caching rule:** every step writes its output files and a manifest. The manifest holds hashes of the input files, the parameters, the step version, and (for Claude steps) the prompt hash. If the manifest matches, the step is skipped. Any single step can be forced to rerun. Editing a prompt re-runs only that Claude step and the steps after it.

---

## 5. The EDL: intent (Claude) → render EDL (code)

Claude never writes timestamps or crop geometry. It writes an **EDL intent** keyed by **global word indices** from `transcript.json`. A pure compiler (`core/src/edl/compile.ts`) turns the intent into the **render EDL** that ffmpeg follows.

**EDL intent (Claude writes this; one per Short):**

```json
{
  "hook": { "from": 2291, "to": 2299 },
  "segments": [
    { "from": 2210, "to": 2236 },
    { "from": 2241, "to": 2305 }
  ],
  "hookText": "10 investors said no",
  "emphasis": [2214, 2272, 2273],
  "keepPauses": [2272],
  "meta": {
    "title": "The brutal truth about raising money",
    "description": "…",
    "hashtags": ["#shorts", "#startups", "#fundraising"]
  },
  "thumbnailWord": 2272,
  "why": "Opens on the rejection count, then the setup, ends on the payoff."
}
```

- `hook` is optional. It's a **cold open** of at most 3.5 s, taken from the punchiest line of the moment and played before the in-order body.
- Hook plus segments last 15–35 s (the hard limit is 60 s). The schema is built per moment, so an out-of-range index or a wrong length goes back to Claude through `runLlm`'s repair retry.
- `keepPauses` keeps a beat before a key line. Code turns every other pause over 0.3 s into a jump cut and drops lone "um/uh"; Claude doesn't list cuts.
- There are no shot overrides, zooms or SFX yet (ADR-0004 amendment). The reframer (§9) decides the framing, and a punch-in alternates at cuts so something changes on screen every 2–4 s.

**Compilation (code, pure and unit-tested):**
1. Word ranges → source times from word timings. Cuts land in the gap between words, then snap to the 30 fps frame grid.
2. Apply the approved filler and pause cuts. Build the source→output time map.
3. Build the default shot plan with `reframe.ts`, then apply overrides.
4. Map zooms, SFX, the hook overlay and the thumbnail to output time. Caption words are remapped too.
5. Emit the render EDL: segments (source times), shots (output times, crop boxes), zooms, a caption word list, audio settings, and meta.

**Validation (code, before rendering):**
- total length within bounds (default 20–60 s, hard max 90 s); every segment ≥ 1.0 s; the teaser ≤ 4 s;
- body segments in order and non-overlapping;
- every face track exists and is on screen at that time; the layout fits the number of visible faces;
- shot changes ≥ 1.2 s apart; zooms ≤ 1.3×, not overlapping, not in the first 0.5 s;
- the caption area never covers a face box (checked against `faces.json`);
- an invalid intent goes back to Claude once with the error list; if it's still invalid, the clip is rejected.

---

## 6. Pipeline (per episode)

```
S1  fetch            yt-dlp (or a local file) → source.mp4 (CFR mezzanine if VFR)
S2  audio            ffmpeg → audio.wav (16 kHz) + audio_48k.wav (+ afftdn/arnndn only if noisy)
S3  transcribe       WhisperX (VAD + align + community-1 diarization) → transcript.json
S4  analyze          scdet, FaceLandmarker, speaker map, AST, loudness → shots/faces/speakers/audio_events/signals
S5  discover  [C]    3 independent Claude passes (+ speaker naming) → candidates
S6  merge+filter     code: merge, dedupe, validate lengths
S7  rank      [C]    bias-controlled pairwise tournament → top N
S8  design    [C]    EDL intent per finalist (with style profile) → compile → validate
S9  render           render EDL → ffmpeg → clips/NN.mp4
S10 review    [C]    contact sheets → intent patches → recompile → re-render (≤2 rounds)
S11 judge     [C]    final strict post / hold / reject verdict per clip
S12 publish          schedule uploads for "post" clips; "hold" goes to the hold queue
S13 learn     [C]    (weekly) analytics → new style profile + examples
```

`[C]` = Claude step.

### S1 Fetch
```bash
yt-dlp -f "bv*[height<=1080]+ba/b" --merge-output-format mp4 -o source.mp4 "<url>"
```
- On failure: `yt-dlp -U`, retry once, then fail the job with a clear reason.
- Local files are also accepted.
- `ffprobe` checks for variable frame rate. If the source is VFR, it's re-encoded once to CFR 30 fps so cuts don't drift A/V sync.

### S2 Audio
```bash
ffmpeg -y -i source.mp4 -vn -ac 1 -ar 16000 audio.wav
```
- A 48 kHz copy is used for the final clip audio.
- The noise floor is measured with `astats` on non-speech stretches. `afftdn` (or `arnndn`) runs only above a threshold, because denoising clean studio audio makes it worse.

### S3 Transcribe
WhisperX with VAD, alignment and pyannote community-1 diarization. `transcript.json` holds:
- sentences: index, start, end, speaker, text, avg confidence, first/last word index;
- words: global index, text, start, end, confidence.

Rules:
- Split sentences on punctuation **and** on pauses over 0.8 s.
- Mark low-confidence sentences (`conf < 0.6`); Claude is told to avoid clips that depend on them.
- Drop segments VAD marks as non-speech. This prevents hallucinated text during music.
- Memory: each worker subcommand is its own process, so VRAM is freed between models. Batch size is small for 6 GB, and it falls back to CPU / int8 automatically.

### S4 Analyze
- **Shots:** ffmpeg `scdet` on a 320 px decode → cut times (cuts that would leave a shot under 0.4 s are ignored).
- **Faces:** FaceLandmarker per shot, sampled at about 5–10 fps. Faces are tracked within each shot and store boxes, landmarks, and blendshape scores (smile, surprise, jaw open).
- **Speaker map (v1):**
  1. For each diarization turn, score each on-screen face track by its mouth-blendshape activity during the turn.
  2. Map `SPEAKER_n` to the track that wins most often. Record a confidence.
  - If the eval shows a wrong-person rate above 5%, vendor LR-ASD behind the same output schema.
- **Audio events:** AST scores on 2 s windows (1 s hop) → laughter, applause, cheering, music, screaming, gasp, explosion, crowd, crying, siren and crash ranges with confidence. A game sound (explosion, crash, siren) up to 3 s before speech is tagged on the next sentence, and the cut starts on it.
- **Signals:** momentary loudness (ffmpeg `ebur128`), words per second, speaker-switch density, expression peaks.

### S5 Discover: three independent passes
Each pass sees the **whole** numbered, tagged transcript, sent via stdin. Chunking is added only if the eval shows quality dropping on long episodes (a 3 h episode is about 75K tokens).
Sources can be any kind of video (podcasts, interviews, challenge and stunt videos, vlogs, streams), so the prompts are genre-neutral and stretches without speech get their own lines with sounds and cut counts (`[—] (12:15–12:22) no speech: cheering, 6 cuts`). A moment that is purely visual, with no sound cue, is invisible to text. If the eval shows that gap on action videos, a frames lens (a storyboard that Claude reads) is the next step.

```
[142] (12:04–12:09) SPEAKER_1: Nobody tells you this about raising money.
[143] (12:09–12:15) SPEAKER_1: The first ten investors all said no. [LOUD]
[144] (12:15–12:17) SPEAKER_2: No way. [LAUGHTER 1.8s] [SURPRISE-FACE]
```

Three lenses, one schema:
1. **Insight/story:** lessons, stories, surprising facts, strong opinions.
2. **Emotion/entertainment:** laughter, conflict, banter, reactions.
3. **Your niche:** with a style profile (Phase 4), this pass looks for the moment types and hooks that go viral in the channel's niche. Phase 8 adds your own best-performing examples. Without a profile, it is a **Shorts-native** lens: instant hook, one idea, quotable line or visual payoff.

Each pass returns 12–20 candidates as **sentence-index ranges**. Each candidate has a score, hook, payoff, `needs_context` (bool), and why. Non-contiguous candidates (setup + payoff) list several ranges.
Pass 1 also maps `SPEAKER_n` to names where the title, description or transcript makes them clear. Titles and overlays can then name people.

### S6 Merge and filter (code)
- Convert indices to times.
- Merge candidates from different passes that overlap by more than 50%. Keep the union of reasons; candidates found by 2–3 passes get a consensus bonus.
- Drop anything flagged `needs_context`, outside the length bounds, or relying on low-confidence sentences.
- Keep the top ~16 by consensus + score.

### S7 Rank: pairwise tournament
One-call scores are poorly calibrated; comparisons are consistent.
- Swiss-style, about 4 rounds. Pairs are **batched** several per call, and **the A/B order is randomized** per pair.
- Close calls are asked again in reverse order. If the answers disagree, the pair counts as a tie.
- Prompt: "Which clip would a viewer of *this channel* be more likely to watch to the end and share? Answer per pair with a reason."
- The top **N** (default 6) go to design. More are designed than will be posted, because QA rejects some.

### S8 Design the EDL intent (one call per Short)
Each of the top 6 ranked moments becomes a **15–35 s, hook-first edit**, not a straight cut. This follows the Phase 2 eval and docs/research/2026-09-28-viral-clips.md.

Inputs:
- the candidate's sentences ±30, with word indices;
- the default shot plan from `reframe.ts`, and the audio events for that range, as compact text;
- the numbered filler and pause cuts that code proposes: pauses over 0.45 s, and edge fillers ("um", "uh", "you know");
- the niche **style profile** (§8) with its 3 annotated example Shorts;
- the EDL intent schema and rules from §5.

Claude decides the segments, the optional teaser, shot overrides, zooms, emphasis words, the hook overlay, SFX, filler approvals, and the meta (title, description, hashtags, thumbnail word). Code compiles and validates the result.

### S9 Render (ffmpeg, deterministic)
Everything is built from the render EDL. ffmpeg runs with `cwd = job folder` and relative paths, which avoids Windows filter-path escaping.
1. For each shot, build a filter chain from its source segments:
   - `single`: crop around the face box;
   - `split`: stack two crops;
   - `fallback`: scale-fit over a blurred, zoomed copy.

   Zooms animate the scale and crop.
2. Concatenate the pieces into one 1080×1920, 30 fps video.
3. Audio:
   - cut the same segments from `audio_48k.wav`,
   - give each piece a 5–10 ms `afade` in/out and concat,
   - mix the SFX,
   - run a **two-pass `loudnorm`** to −14 LUFS.
4. Captions: generate ASS from the remapped word timings.
   - 2–4 words per line, with the current word highlighted and a word-pop animation (`\t` scale bounce).
   - Emphasis words are coloured, and the hook overlay sits at the top.
   - Captions stay in the Shorts safe zone and away from faces. They're burned in with `ass=` and the bundled fonts (`fontsdir`).
5. Encode: NVENC H.264 (CQ ~19), or libx264 CRF 18–20 as the fallback; AAC 160k; `+faststart`.
6. Thumbnail: the frame at the thumbnail word.

A re-render after a review patch reruns no analysis.

### S10 Visual review loop (images, ≤2 rounds)
For each rendered clip, generate:
- a **contact sheet**: one frame every ~1.5 s in a grid, with timestamps (ffmpeg `tile`);
- **caption frames**: 4 full-size frames at caption-heavy moments;
- the first (hook) frame at full size.

Claude gets these images through `--add-dir <review dir> --tools Read`, with the exact file paths listed in the prompt, plus the EDL intent. It checks a fixed checklist:
- a face cut off, or the wrong person on screen;
- an empty or awkward frame;
- a caption that covers a face or is unreadable;
- layout flicker;
- a weak hook frame;
- anything confusing without context.

It returns `pass` or a list of **intent patches**, which use word indices. Code applies the patches, recompiles, re-validates and re-renders, then reviews once more at most.

*As built (Phase 5):*
- The review answers `pass`, `fix` (a whole revised EDL intent, validated exactly like a design) or `drop`.
- A fix is saved as `shorts/NN.fix.json`, re-rendered through the same renderer (including the VTuber avatar check), and reviewed once more. A second fix drops the Short.
- The frames are 720 px wide, to save tokens.

### S11 Final judge
A separate, strict call sees the transcript excerpt, the EDL intent, the contact sheet and the title. It has a different prompt and no memory of the design call. It returns:
- `post`: publish-ready;
- `hold`: probably good but uncertain (goes to the hold queue);
- `reject`: with a reason (logged, and used in learning).

Rubric (each scored 1–5): hook in the first 2 s, standalone clarity, payoff, visual quality, caption quality, title accuracy (no misleading claims).
- Default rule: **post only if every item is ≥ 4**; hold if the average is ≥ 3.5; otherwise reject.
- Post at most **K** clips per episode (default 4).
- The thresholds are calibrated on the eval set and against 2 weeks of your own verdicts, because same-model judging tends to be lenient.

*As built (Phase 5): the judge is a safety gate, not a critic.*
- **The audience benchmark:** the rubric above was tested on real data. For each streamer clip channel, its 4 most- and 4 least-viewed settled Shorts were judged blind. The rubric's average told the hit from the flop only **57%** of the time (50% = chance). Payoff was the best item at 60% and hook was 50%. It would have rejected half of the real hits, such as absurd meme loops with ~10 M views.
- **So the judge now lists only concrete editing failures:** `framing`, `ending`, `captions`, `title` (misleading) and `context`. No failures means post, in ranking order, at most 4 per video. Any failure means hold, with the reasons, for you to decide.
- **Who picks what goes viral:** ranking plus the niche style profile, and later your own channel's analytics (S13).
- **Inputs:** the judge sees the review images, the Short's words in playing order, the title, the hook text and the description. It never sees the design's `why` or the review notes.
- **Outputs:** `shorts/judged.json` is the hold queue's data until the app screen exists (Phase 6).
- **Measured by:**
  - `pnpm snip benchmark <niche>`: how often the gate holds real, published Shorts (false alarms);
  - the eval report's "Safety gate vs your ratings": Bad Shorts posted, and liked ones held.
- **The judge page** shows the verdict only after you rate.

### S12 Publish
- Uploads use the YouTube Data API: a vertical video with `#Shorts` in the title or description, `containsSyntheticMedia: false`, and `privacyStatus: private` + `publishAt` for scheduling.
  - `publishAt` is ignored unless the status is private. The validator enforces this.
- Posts are spread across the day in default slots, which you can adjust and analytics later tunes.
- **Quota:** since June 2026, uploads use their own bucket (about 100 a day). The quota ledger still records usage and pushes extras to the next day. Verify the current numbers in Phase 7.
- **Audit:** projects that haven't passed Google's API audit can only upload as private. Apply for the audit early. Until it's approved, the app uploads as private and notifies you.
- **OAuth:** the consent screen must be set to **In production** (unverified is fine for personal use). Apps left in "Testing" issue refresh tokens that expire after 7 days.
- Duplicate check: never post a clip whose source range overlaps an already-posted clip from the same episode by more than 30%.
- **As built (Phase 7, 2026-10-03, ADR-0008):**
  - Plain `fetch`, no SDK.
  - Uploads go up a day ahead, private with `publishAt`; a `ref` in the description makes retries idempotent.
  - Auto-post what the gate passes, or what you approve.
  - Default slots 12:00 and 19:00 per channel.
  - A missed slot moves to the next free one.
  - A post kept private (no audit) becomes "publish in Studio".
  - The quota was verified: 100 uploads a day in their own bucket.

### S13 Learn (weekly)
- Pull per-video stats after 48 hours and after 7 days: views, average view percentage, likes, subscribers gained.
- Label clips: the top 25% are winners and the bottom 25% losers (by average view percentage first, then views).
- Claude reads the winners' and losers' transcripts, EDL intents and titles. It writes a new **style profile** + **prompt examples**, saved as a new `style_versions` row.
- Guardrail: a new style version replaces the old one only if it's based on ≥ 20 posted clips. Old versions are kept for rollback.
- **As built (Phase 8, 2026-10-03, ADR-0009):**
  - **Stats:** each Short's numbers cover its first 7 Pacific days. They're read every 6 hours from day 2 and are final at day 10. Engaged views break ties.
  - **Learning:** weekly per channel, from 20 final Shorts (the latest 60). Claude rewrites the patterns, notes and examples; the pacing stays.
  - **New jobs** use the active version.
  - **Stats screen:** rollback and Learn now.

---

## 7. Claude integration

### One entry point
Every Claude call goes through `runLlm` in `packages/core/src/llm/index.ts`. Nothing else spawns `claude`.
`SNIPSTER_LLM=api` would switch to an API implementation later (§15); until then only the CLI implementation exists (YAGNI).

### The CLI call (`packages/core/src/llm/claude-cli.ts`, sketch)

```ts
const args = [
  '-p', '--output-format', 'stream-json', '--verbose',
  '--json-schema', JSON.stringify(z.toJSONSchema(schema, { target: 'draft-7' })),
  '--model', model, '--effort', effort,          // per-step settings (defaults: opus, high)
  '--system-prompt-file', systemPromptPath,      // replaces the coding-agent prompt; cached across calls
  '--tools', imagesDir ? 'Read' : '',            // allowlist; nothing else is available
  '--setting-sources', 'project',                 // no user plugins, hooks or settings
  '--strict-mcp-config',                         // no MCP servers
  '--disable-slash-commands',                    // no skills
  '--no-session-persistence',                    // no ~/.claude/projects clutter
  '--max-turns', imagesDir ? '12' : '4',
  ...(imagesDir ? ['--add-dir', imagesDir, '--allowedTools', 'Read'] : []),
];
// cwd: fresh temp dir; env: process.env minus ANTHROPIC_API_KEY; prompt on stdin (never argv).
```

Rules:
- **The prompt goes on stdin.** Windows limits the command line to about 32K characters, and a transcript is around 100K.
- **Isolation:** a temp cwd alone still loads your user plugins, MCP servers, hooks and CLAUDE.md. `--bare` would skip them, but it refuses subscription (OAuth) login. `--setting-sources project` plus the flags above give a clean call: verified in Phase 0 with `pnpm snip probe-llm` (tools = StructuredOutput only, no MCP servers, built-in plugins only).
- **Schema dialect:** the CLI rejects JSON Schema draft 2020-12 (Zod's default), so schemas are generated as draft-07.
- **Output:** read the stream to its final `result` event. The object is in `structured_output`; also log `usage` and `total_cost_usd`. **Re-validate with the same Zod schema.** A failure gets one repair retry, and then the step fails.
- **Quota:** a `rate_limit_event` with status `rejected`, `api_error_status` 429, or a `system/api_retry` event with `error` = `rate_limit`/`billing_error` raises `QuotaError`. Error-text regexes are only a fallback. Other errors fail the step; the CLI already retries transient API errors itself (`api_retry`).
- Always check the exit code. Kill on timeout (default 15 min). Write the raw stream to `logs/`.
- All CLI flags live in this one file. Check `claude --help` after updates; flag changes need an ADR-0005 update.
- Tests never call the real CLI: `replay.ts` serves recorded outputs from `fixtures/llm/`.

### Claude calls per episode (typical)

| Step | Calls | Model (default) |
|---|---|---|
| S5 discover | 3 | Opus |
| S7 rank | 3–6 | Opus |
| S8 design (+ repairs) | 6–8 | Opus |
| S10 review | 6–12 | Opus (images) |
| S11 judge | 6 | Opus |
| **Total** | **~25–35** | |
| S13 learn | 1–2 per week | Opus |

This is heavy by design. The model and effort are per-step settings; the `fable` alias is available if your plan includes it.
If you hit limits regularly, change `review_model` to Sonnet first, then `rank_model`. Keep discovery, design and the judge on the top model.

---

## 8. Style profile per niche (ADR-0007)

There is one profile per channel niche: **streamers** (famous Twitch/Kick streamers) and **vtubers** (famous VTubers). Each channel covers many creators.

**Input:** `styles/<niche>.json` lists clip channels. `pnpm snip style <niche>` builds `styles/<niche>.profile.json` in five steps:
1. It lists each channel's latest Shorts with yt-dlp (flat listing, no download).
2. It takes the most-viewed few per channel, so no channel dominates.
3. It downloads, transcribes and cut-detects each reference. These are the same cached steps as the eval's official Shorts.
4. It measures length, cuts per 10 s, words per second, first-word time and pause length. Code keeps p25/median/p75 per niche.
5. One Claude call reads the transcripts, titles, views and measurements. It returns the moment types that go viral in the niche, hook patterns, title patterns, notes, and 3 annotated examples.

References are analyzed only and never reposted. Their files live in the local jobs folder.

**Used by:**
- **S8 design:** a style block with the length and pacing, hook and title patterns, notes and the 3 examples. It follows the design rules and never overrides them.
- **S5 discovery:** the third pass becomes a niche lens built from the moment types and hook patterns.

**Not used by:** captions, colours, zooms and code bounds, which stay your settings (Phase 3 choices). There is no frame or caption analysis. `pnpm snip style` prints the niche's pacing next to Snipster's, so a render change stays your decision.

From week 3 on, S13 blends in what **your own** winners show, and your data gradually outweighs the references.

---

## 9. Reframing rules (code-first: `core/src/edl/reframe.ts`)

The rules are an algorithm, so code computes the default shot plan from shots, face tracks and the speaker map. Claude only overrides specific shots, and gives a reason.
- **Per shot, never across cuts.** Face tracks reset at every camera cut.
- **Single layout:** a 9:16 crop around the speaking face. The face centre sits at about 35% from the top, and the face is about 30–40% of the frame height.
- **Split layout:** when two visible people alternate within about 3 s, or react to each other. The speaker goes on top.
- **Wide single:** when two faces are close together, a crop that contains both.
- **Stream layout:** the content goes on top (1080×1152) and the facecam below (1080×768).
  - **As built (2026-10-02):** the facecam is found per piece, because streamers move it between scenes. The whole-frame faces pass can't see a facecam face, so at render time a worker scan (`camfind`) runs the face landmarker on full-resolution edge tiles, 2 frames a second, only inside each Short's source spans.
  - A tiny face (under 1% of the frame) near an edge, steady through at least half the piece, is the cam.
  - A channel's saved box is used as drawn when the cam face is inside it; it is otherwise a hint.
  - A piece with no cam face doesn't use this layout.
  - A VTuber avatar always uses its saved box, because anime faces aren't detected.
  - **Game-first (Phase 13):** an action Short (game sounds and speechless stretches over 1 s cover at least 25% of it) gets a 1080×1344 game panel over a 1080×576 cam strip. The taller panel shows less of the game's width, so the framing director is asked where the action is, and the content crop follows it. The scan's cam stays.
- **Fallback layout:** no face, slides/screen share, or (for now) a VTuber avatar → the full frame scaled to width over a blurred background.
- **Punch-in:** within one camera shot, the crop alternates between 1.0 and 1.1 scale at each jump cut, and pieces are split at least every 4 s.
- **Stable camera:** within a shot the crop stays fixed unless the face drifts out of the central 60%. Then it repositions hard at the next word boundary (no slow pans).
- **Minimum shot length** in the output: 1.2 s.
- If the speaker-map confidence is low for a stretch, prefer the fallback or wide layout over guessing.

---

## 10. Autonomous mode (the daemon)

- Runs from the Electron tray, or on its own, started at login (login item or Task Scheduler).
- **Sources:** channel RSS feeds are polled every 30 minutes. New videos from sources marked `allowed = true` create jobs; sources not marked allowed are ignored, no exceptions.
  - RSS also lists Shorts, lives and premieres. `yt-dlp --dump-json` (no download) filters by duration and live status before a job is created.
- **Nightly window** (default 00:00–08:00): the heavy steps (S2–S4, S9) run then, and the daemon holds a power-save blocker so the laptop doesn't sleep. Claude steps run whenever quota allows.
- **Concurrency:** one heavy media job at a time (6 GB VRAM); up to 2 Claude calls in parallel.
- **Hold queue:** held clips appear in the app with the judge's reasons. Optional setting (off by default): auto-post held clips after N days if nothing better was posted that day.
- **Notifications:** a daily summary (clips posted, held, rejected), plus alerts for auth expiry, audit or quota problems, repeated failures, and low disk space.
- **Disk policy:** delete `source.mp4` and intermediate files 14 days after a job completes. Keep EDLs, metadata and the final clips.
- **Kill switch:** a "Pause autonomous posting" toggle in the tray. Processing continues; posting stops.
- **As built (Phase 7):**
  - Discovery runs every 30 min:
    - YouTube: RSS plus `videos.list` (`actualEndTime`, at least 30 min);
    - Twitch: Helix archive (the VOD of a live stream waits);
    - a 3-day lookback.
  - Jobs found this way run in the nightly window; yours run at once.
  - Keep-awake goes through `SetThreadExecutionState`.
  - The tray has Pause/Resume posting.
  - Alerts become Windows notifications, plus a daily summary after 21:00.
  - Not built: Telegram (later), and the power-save blocker as Electron's. The daemon's PowerShell child does that job.

---

## 11. Reliability ("fail safe") checklist

| Failure | Handling |
|---|---|
| yt-dlp breaks | Auto `yt-dlp -U`, retry, then fail the job with a reason; startup check for Deno |
| Worker crash / GPU OOM | Retry once on a smaller model / CPU, then fail the step |
| Claude quota hit | `api_retry`/rate-limit signal → pause Claude steps, retry every 30 min |
| Claude output fails the Zod schema | One repair attempt, then fail the step |
| Claude returns an invalid EDL intent | One repair attempt with the validation errors, then reject the clip |
| Claude auth expired | Pause Claude steps; notify you to log in (or use a `setup-token` token) |
| Hallucinated transcript text | VAD + confidence filter; clips avoid low-confidence sentences |
| Wrong person on screen | Speaker-map confidence → fallback/wide; visual review; judge |
| VFR source / A/V drift | CFR mezzanine in S1; cuts snapped to the frame grid |
| Bad or misleading title | Judge rubric item "title accuracy" |
| Duplicate posts | Source-range overlap check against `posts` |
| YouTube quota / audit | Queue for the next day; private uploads until the audit passes |
| OAuth refresh token expired | Consent screen "In production"; the startup check tests the token |
| App restart mid-job | The state machine resumes from the last completed step |
| Bad style update | Minimum 20 clips per update; rollback to the previous version |
| Unexpected API billing | `ANTHROPIC_API_KEY` always removed from the spawn env; auth mode shown in the UI |

---

## 12. The app UI

1. **Home:** paste a link or drop a file → **Clip it**. Toggle: "Autonomous mode" on/off.
2. **Queue:** jobs with a stage checklist and live progress (SSE). Waiting-for-quota is shown clearly.
3. **Clips:** a grid of vertical previews with status (posted / scheduled / held / rejected), scores, "why" and the judge's notes.
   - Actions: post now, re-render, open file, reject.
   - Media is served through a custom `snipster-media://` protocol limited to the jobs folder. `webSecurity` is never turned off.
4. **Sources:** add a channel, mark it **allowed**, and add a rights note and a niche description.
5. **Stats:** posted clips with views and retention; the current style profile; style history with rollback; Claude calls per day.
   *As built (Phase 8):* per channel, each published Short's first-week numbers with a winner or loser badge, and the style versions with their notes, their Shorts' average view %, Use this version, and Learn now. Claude calls per day aren't shown.
6. **Settings:** clips per episode, post limit per day, posting slots, model and effort per step, caption fonts, disk policy, nightly window.
*As built (Phase 6):*
- **Home:** a link plus an allowed source, then Clip it. Autonomous mode comes in Phase 7.
- **Queue:** the live step checklist.
- **Clips:** the gate's verdict and failure reasons, plus Approve / Reject / Undo / Open folder. Approved means "ready to post" for Phase 7.
- **Sources:** each source has a niche (with a style profile), an allowed switch, and a cam box drawn on a frame of a VOD, with a VTuber avatar toggle.
- **Settings:** the model and effort per Claude step, Shorts per video, and posts per video. Posting slots, the nightly window and the disk policy come with Phases 7 and 9.
- **Live updates:** the app gets them over the daemon's `/events` SSE stream. EventSource can't send headers, so the token goes in a query parameter; the daemon listens on 127.0.0.1 only.

7. **Startup checks:**
   - claude (installed + logged in);
   - ffmpeg (8.x, with libass and NVENC);
   - yt-dlp, Deno, the Python env;
   - the Hugging Face token and pyannote model access;
   - YouTube auth;
   - the GPU.

---

## 13. Quality measurement

- **Eval set (`eval/`):** 8–10 episodes from channels that **publish their own official clips/Shorts**.
  - Those clips are matched back to the full episode by transcript alignment, so the creator's own picks become the ground truth.
  - You can add your own picks on top.
  - `pnpm eval` reports discovery recall@N, ranking agreement, and the judge's pass rate, from recorded runs.
- **Render golden tests:** fixed render EDLs rendered from fixtures. They compare exact durations, stream properties and decoded-frame SSIM against goldens, not byte hashes, which differ between encoders and ffmpeg versions.
- **Live metric:** the average view percentage of posted clips, week over week, per style version.
- Rule: prompt changes are kept only if the eval hit rate doesn't drop.

---

## 14. Build phases

Each phase gets a one-page plan (`/plan-feature`), is built test-first for pure logic, and ends with `pnpm check` and **one commit**. Keep `fixtures/` short: 2–10 minutes of your own content.

| # | Phase | Deliverable |
|---|---|---|
| 0 | Scaffold | See the list below the table |
| 1 | Media analysis | S1–S4 from the CLI: fetch, CFR, conditional denoise, transcript + diarization, shots, faces, speaker map, audio events, signals, with caching; ML dependency batch (torch cu128 via the uv index) |
| 2 | Moment engine + eval | S5–S7: tagged transcript, three passes + speaker naming, merge, bias-controlled tournament; eval harness (official-clip matching) + `pnpm eval` |
| 3 | EDL + renderer | EDL intent schema, compiler, validator, `reframe.ts`, filler proposals, ASS captions, ffmpeg graph builder, audio chain, S8 design with a default style; `pnpm snip`. **First postable clips.** |
| 4 | Style profile | Per-niche profile from the top Shorts of clip channels (measurements + Claude's description); S8 design and the niche discovery lens use it |
| 5 | Review + judge | Contact sheets, S10 patch loop, S11 judge, hold queue, judge calibration |
| 6 | App UI | Home, queue, clips, sources, settings, startup-check screen (through the daemon API) |
| 7 | YouTube + daemon autonomy | OAuth, upload scheduling, quota ledger, RSS sources, nightly window, tray, kill switch, notifications |
| 8 | Learning loop | Analytics pulls, weekly style updates, rollback, stats screen |
| 9 | Speed | Audio-only download first; moments found from text; only the video around the designed Shorts downloaded and aligned to the audio (plan: docs/plans/2026-10-03-phase-9-speed.md) |
| 10 | Hardening | §11 failure-table tests; disk policy and start at login (both done early); the app starts the daemon outside its terminal |
| 11 | Redesign | A premium, professional look for every screen from the user's HTML/Tailwind mockups: design tokens, a shared component set, each screen rebuilt with the same functions (React + Tailwind, no component library) |
| 12 | Standalone Windows app | Installer and Start menu entry, bundled tools, worker set up on first run, no dev terminal; for your own use (selling is a separate, later decision) |
| 13 | GTA 6 launch | Twitch clips, game sounds, game-first framing, ideas ported from openshorts, installer 1.7.0, optional effects test (plan: docs/plans/2026-11-09-phase-13-gta-launch.md) |
| 14 | Kick + Instagram Reels | Kick as a source; Reels auto-posting from the same queue. TikTok skipped: no payout from India (plan: docs/plans/2026-11-12-phase-14-kick-instagram.md) |
| 17 | Silent moments | Gameplay with no speech becomes pickable and stays in the Short: silence indexed as ticks, a tick-tolerant editor, wordless Shorts, and a look step where Claude describes frames of silent candidates (plan: docs/plans/2026-11-19-phase-17-silent-moments.md) |
| 18 | Linux | Snipster on Ubuntu LTS like on Windows: Linux branches for the OS glue (process trees, lock, data folder, keep-awake, start at login, ComfyUI) and a `.deb` installer (plan: docs/plans/2026-11-22-phase-18-linux.md) |

**Phase 0 deliverables:**
- `shared` schemas: job, step state, settings.
- `core`:
  - DB (`node:sqlite` + migrations);
  - `runLlm` (isolation flags, stdin, Zod → JSON Schema, `QuotaError`, fixture replay) plus a hello-world schema call;
  - startup checks;
  - step runner + manifest cache.
- `daemon`: local API + queue.
- `app`: a status screen through the daemon.

---

## 15. Switching to API mode (only if you ever share it)

1. Implement `packages/core/src/llm/claude-api.ts` with the Anthropic SDK (structured outputs + image inputs), with the same inputs and outputs as the CLI version. This needs `/add-dependency`.
2. Store the key with Electron `safeStorage`.
3. Set `SNIPSTER_LLM=api`, and drop the claude CLI startup check in that mode.
4. Each user brings their own key and their own YouTube auth.

---

## 16. Content rules (built into the app)

- Only process sources marked **allowed**: your own content, or creators who explicitly permit clipping (many podcasts run clipping programs). Store the permission note on the source.
- YouTube penalizes mass-produced, templated or repetitive content ("inauthentic content"). To reduce that risk:
  - keep a daily post limit that you set;
  - write distinct titles;
  - vary caption and layout choices within the style profile;
  - prefer sources where you add value (your own shows, permitted creators in one niche).
- Titles must be accurate to the clip; the judge enforces this.

---

## 17. Quick-start checklist

- [ ] Toolchain: already pinned by mise (Node, pnpm, uv). ffmpeg 8 is installed. Install **yt-dlp** and **Deno** (`winget install yt-dlp.yt-dlp DenoLand.Deno`). Log in with `claude`.
- [ ] Hugging Face token; accept the terms for `pyannote/speaker-diarization-community-1`.
- [ ] Google Cloud project:
  - enable the YouTube Data API + Analytics API;
  - create a desktop OAuth client;
  - set the consent screen to **In production**;
  - **apply for the API audit early**.
- [ ] 2–3 short fixture videos of your own content (2–10 min).
- [ ] Collect 20–40 reference Shorts in your niche into `references/`.
- [ ] Eval set: 8–10 episodes from channels with official clips (plus your own picks).
- [ ] Phases 0–3 → first postable clips (review them yourself at this stage).
- [ ] Phases 4–5 → style + self-review; compare the judge's decisions with your own for 2 weeks.
- [ ] Phases 6–9 → UI, autonomous posting, learning, hardening.
- [ ] Turn on autonomous posting only after the judge agrees with you on most clips.
