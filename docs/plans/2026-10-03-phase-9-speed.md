# Phase 9: speed (audio first, video only where it's needed)

## Goal
For a stream link, download only the audio first. Find and design the Shorts from it, then download just the stretches of video the Shorts can use (product-plan §6 S1–S4 and S9, §10).
- **Measured now** on a 5.4 h 1080p60 VOD (2026-10-02): 4 h 05 min.
  - About 2 h 55 min of it is the 14 GB download plus scene cuts and faces over the whole video.
- **Target:** about 1 h 20 min, under 2 GB of disk, the same video quality, and A/V in sync.

## Smallest design that works
1. **Two modes, one shape.**
   - Links use *sections* mode; local files and `pnpm eval` keep *full* mode.
   - In both modes, `video/index.json` lists the video files with the source times they cover: `[{file, start, end}]`. Full mode lists one entry, `source.mp4` over 0–duration.
   - Everything that reads video goes through a pure `locate(index, start, end) → {file, seekS}`: render (`graph.ts`), camfind and the avatar check.
   - A span no file covers raises a typed error.
2. **The order in sections mode:**
   - fetch-audio → audio → transcribe → diarize → transcript → audio-events → signals → metadata;
   - then discover ×3 → merge → rank → design (all on text);
   - then **fetch-video** → shots → faces → speakers → render → review → judge.
3. **fetch-audio:** yt-dlp `-f ba/wa`.
   - Twitch's `Audio_Only` or YouTube's best audio, with the smallest video-with-audio as a fallback.
   - It keeps today's fetch behaviour: the live-stream filter, the bot-check retry, the yt-dlp update and retry, and progress.
   - It writes `media.json {durationS}`. The audio step reads that file instead of `source.mp4`. Discover reads the duration from `media.json`.
4. **Moment finding without video.**
   - Signals drops faces (`[SMILE]`/`[SURPRISE]`).
   - The tagged transcript drops cut counts, and `shots.json` leaves `TAG_INPUT_FILES`.
   - The eval runs before and after this, and the result goes in PROGRESS.
5. **fetch-video:**
   - **Ranges:** each designed Short's design window (its candidate ± 30 sentences, the same bounds review fixes stay inside), plus 10 s margins. Overlapping ranges are merged and the result is clamped to the duration. Pure.
   - **Download:** each range is downloaded at today's format (`bv*[height<=1080]+ba`) with `--download-sections`, reusing `frame.ts`'s args.
   - **Sync:** a section's real start can be off by a few seconds (it cuts at the nearest chunk). A new worker command `align` cross-correlates the section's audio with `audio.wav` near the expected time, using `torch.fft` (torch is already a dependency). Weak correlation fails the step with a reason.
   - **Output:** `video/index.json`, and `probe.json` from the first section. A VFR section is re-encoded to constant fps with the existing `encodeArgs`.
6. **Shots and faces run per index entry.** Their times are shifted to source time and merged into the same `shots.json`/`faces.json`, so compile, reframe and speakers stay as they are.
7. **Disk cleanup** also frees `video/` and the audio download.

## Files to touch
- **Existing (core):**
  - `steps/{fetch,audio,shots,analysis,signals,discover,shorts,camfind}.ts`
  - `render/{graph,avatar-check}.ts`
  - `moments/tagged-transcript.ts`
  - `pipeline.ts`
  - `jobs/free.ts`
  - `frame.ts`
- **Existing (elsewhere):**
  - `shared/src/{analysis,index}.ts` (signals without expressions; `MediaSchema`, `VideoIndexSchema`)
  - `daemon/src/eval.ts` (full mode)
  - `worker/src/snipster_worker/cli.py`
- **New:**
  - `core/src/steps/fetch-audio.ts`
  - `core/src/steps/fetch-video.ts`
  - `core/src/media/sections.ts` (ranges, merge, locate)
  - `worker/src/snipster_worker/align.py`
  - tests next to each

## Tests to write (first, run red)
- **Pure (`sections.ts`):**
  - ranges from windows plus margins, merged and clamped;
  - `locate` finds the file and local seek, and throws for a span no file covers.
- **fetch-audio** (fake runner):
  - it picks the audio format;
  - it falls back to the smallest video;
  - it skips a live stream;
  - it retries after the bot check;
  - it writes `media.json`.
- **fetch-video** (fake runner and fake align):
  - section args use the 1080p format;
  - the index holds the aligned offsets;
  - weak alignment fails with a reason;
  - a VFR section is re-encoded.
- **Video readers:**
  - shots and faces per section are shifted to source time;
  - render, camfind and the avatar check seek into the right section file.
- **Moment finding:**
  - signals no longer need faces;
  - the tagged transcript has no smile or cut tags.
- **Full mode:** local files and the eval still produce today's job folder (existing tests stay green).
- **Worker** (`pytest`): `align` finds a known offset in a synthetic signal within 10 ms, and reports low confidence on noise.
- **Manual:** one Twitch VOD and one YouTube VOD end to end.
  - Time and disk use, against the numbers above.
  - A/V sync checked by eye at every cut of 3 Shorts.
- **Fixtures:** yt-dlp `--print` outputs for the audio and section downloads, and a short synthetic WAV pair for `align`.

## Out of scope (future)
- **Face and cut cues for moment finding.** After discovery, download the 20–30 candidates' parts (about 1.3 GB), run faces and scene cuts there, and give `[SMILE]`, `[SURPRISE]` and cut counts to the ranking. They're minor (small facecams, nothing for VTubers), so they're skipped for now. Add them back if the eval or your ratings show moments being missed.
- Fetching captions from YouTube instead of transcribing (they're worse, have no speaker labels, and Twitch has none).
- Skipping speaker detection (23 min) on solo streams.
- Running the GPU steps in parallel with downloads.

## New dependencies
None. yt-dlp, ffmpeg and torch are already used.

## As built (2026-10-04)
- **Alignment is in TypeScript** (`core/src/media/align.ts`, a small FFT), not a worker command: the worker's tests run without numpy or torch, and it left the worker untouched while a nightly job used it. The match uses 20 s of sound at 8 kHz, searched within ±10 s.
- **Section formats are HLS only.** Twitch uses its one stream with sound; YouTube uses its HLS H.264 video plus HLS audio. YouTube's single-file AV1/VP9 + Opus formats seek over a throttled download and never finished a section.
- **Discover takes the stream's length from the end of the transcript**, so its prompt needs no video.
- **yt-dlp `--file-access-retries 20`** on every download, after antivirus locked a download piece overnight.
