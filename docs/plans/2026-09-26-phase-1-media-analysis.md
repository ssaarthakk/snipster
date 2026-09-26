# Phase 1 – Media analysis (S1–S4)

## Goal
`pnpm snip run <url|file>` turns a source into cached, validated analysis files in the job folder. Those files are what Phases 2–3 build on (product-plan §6 S1–S4, §4 Data):
- transcript (words + sentences + speakers)
- shots
- face tracks
- speaker→face map
- audio events
- per-sentence signals

## Smallest design that works
The worker only runs ML models and prints raw results. All business logic (sentences, speaker mapping, event ranges, signals) is pure TypeScript in `core`, validated with Zod schemas from `shared`.

| # | Step (core/src/steps) | How | Output |
|---|---|---|---|
| 1 | `fetch` | yt-dlp (URL, `-U` + one retry on failure) or copy (local file). ffprobe; if VFR, re-encode to CFR 30 (NVENC, libx264 fallback) | `source.mp4`, `probe.json` |
| 2 | `audio` | ffmpeg → 16 kHz mono + 48 kHz. Measure the noise floor (`astats`); run `afftdn` only above the threshold | `audio.wav`, `audio_48k.wav`, `audio.json` |
| 3 | `transcribe` | worker: WhisperX `large-v3-turbo` + wav2vec2 alignment (GPU, int8/float16 fallback) | `asr.json` (raw words) |
| 4 | `diarize` | worker: pyannote `speaker-diarization-community-1` (needs `HF_TOKEN`) | `diarization.json` (turns) |
| 5 | `transcript` | TS: fill missing word times; assign speakers by overlap; split sentences on `.?!` or a pause > 0.8 s; global word indices; low-confidence flag (< 0.6) | `transcript.json` |
| 6 | `shots` | TS: ffmpeg `scdet` on a downscaled decode → cut times | `shots.json` |
| 7 | `faces` | worker: ffmpeg pipes 5 fps frames into MediaPipe `FaceLandmarker` (VIDEO mode, 52 blendshapes). IoU tracking within each shot | `faces.json` (tracks: boxes + jawOpen/smile/surprise) |
| 8 | `speakers` | TS: per shot, score each face track's mouth movement during each diarized speaker's turns vs other turns. Best contrast = speaker, with a confidence | `speakers.json` |
| 9 | `audio-events` | worker: AST AudioSet classifier (transformers, already a WhisperX dependency) on 1 s-hop windows → scores. TS: threshold + merge into ranges (laughter, applause, music, cheering) | `audio_events.json` |
| 10 | `signals` | TS: ffmpeg `ebur128` momentary loudness + transcript + faces → per sentence: loudness, words/s, speaker switch, max smile/surprise | `signals.json` |

- **Worker CLI:** `snipster-worker transcribe | diarize | faces | audio-events | doctor`. Each subcommand is its own process, so VRAM is freed on exit. Every run ends with a `result` or `error` JSON line.
- **Core wrapper:** `core/src/worker.ts` runs `uv run --directory worker --group ml snipster-worker …` through `proc.ts` and validates the lines.
- **Progress:** `RunOptions` gains `onLine`, so the CLI can print worker progress as it arrives.
- **CLI:**
  - `pnpm snip run <url|file> [--force <step>]` runs the steps in-process with `runSteps`.
  - Job id = hash of the source, so reruns hit the cache. `--force` deletes that step's manifest.
  - The daemon queue loop waits for Phase 6/7, where the UI and RSS need it.
- **`python worker` check:** now runs `doctor`, which imports torch and reports the CUDA device.

## Files to touch
- **Existing:**
  - `core/src/proc.ts` (`onLine`), `core/src/checks.ts` (`doctor`), `core/src/index.ts`
  - `daemon/src/cli.ts` (`run`)
  - `worker/pyproject.toml` (`ml` group + cu128 index), `worker/src/snipster_worker/cli.py`
  - ADR-0006 (PySceneDetect → ffmpeg `scdet`; PANNs → AST via transformers)
- **New:**
  - `shared/src/{transcript,analysis}.ts`
  - `core/src/steps/{fetch,audio,transcript,shots,speakers,audio-events,signals}.ts`, `core/src/worker.ts`, `core/src/pipeline.ts`
  - `worker/src/snipster_worker/{protocol,tracking,asr,diarize,faces,audio_events,doctor}.py`
  - Tests next to each file

## Tests to write
- **TS** (recorded tool output + small builders, no ML):
  - fetch picks yt-dlp args and retries with `-U` once
  - VFR detection from ffprobe JSON
  - `afftdn` only above the noise threshold
  - scdet and ebur128 parsing
  - transcript: sentence splits, missing word times, speaker overlap, low-confidence flag
  - speaker map: picks the moving mouth and returns low confidence when ambiguous
  - event range merging; per-sentence signals
  - the worker wrapper rejects invalid lines and surfaces `error` lines
  - `pnpm snip run` skips cached steps
- **Python:**
  - `tracking` (IoU matching, gaps, per-shot reset)
  - the protocol lines
  - ML wrappers are `@pytest.mark.heavy`, run by hand, never in CI
- **End to end, by hand:**
  - a synthetic clip (two Windows TTS voices + two video sources with a hard cut) now;
  - your 2–10 minute fixtures when you provide them;
  - then a rerun to confirm every step is a cache hit.

## Out of scope
The daemon queue loop, live progress over SSE, LR-ASD, Parakeet, and multi-language (English only for now; WhisperX detects the language and records it).

## New dependencies (worker only, optional group `ml`, so CI and unit tests never install them)
| Package | Version | Why | Licence | Size |
|---|---|---|---|---|
| whisperx | 3.8.6 (2026-05-25) | ASR + word alignment + diarization wrapper; brings faster-whisper, ctranslate2, pyannote-audio 4.0.7, transformers 4.57.6 | BSD-2 | 17 MB (+ deps) |
| torch / torchaudio / torchvision | 2.8.0 / 2.8.0 / 0.23.0, **+cu128** via an explicit uv index | GPU for all models; whisperx pins `torch~=2.8.0` | BSD-3 | 3.46 GB / 5 MB / 8 MB |
| mediapipe | 1.0.1 (2026-08-14) | Face landmarks + blendshapes (Tasks API); brings opencv-contrib-python | Apache-2.0 | 20 MB |

- **Resolution:** verified by a dry `uv lock` on Windows / Python 3.12.
- **Removed from ADR-0006:** PySceneDetect (it needs `opencv-python`, which clashes with MediaPipe's OpenCV) and PANNs (its Windows install shells out to `wget`).
- **Model downloads on first run** (not packages):
  - Whisper turbo (~1.6 GB)
  - the wav2vec2 aligner (~360 MB)
  - community-1 (HF token)
  - AST (~350 MB)
  - `face_landmarker.task` (~4 MB)
- **Known risk:** pyannote 4 decodes audio with torchcodec, which needs shared FFmpeg DLLs on Windows. Passing an in-memory waveform avoids that path; if it doesn't, the fallback is the shared FFmpeg build from winget.

## As built (2026-09-26)
- **Installed:** the `ml` group (whisperx 3.8.6, torch/torchaudio/torchvision 2.8.0/2.8.0/0.23.0+cu128, mediapipe 1.0.1). CUDA works on the RTX 4050 for both torch and ctranslate2.
- **pyannote / torchcodec:** pyannote 4 logs a torchcodec warning, because there are no shared FFmpeg DLLs. That's harmless: the worker passes an in-memory waveform.
- **Worker output:** the worker sends every library `print` to stderr (`claim_stdout`), so stdout carries protocol lines only.
- **Pyright:** ML wrappers run in basic mode with a documented header. Two real `None` cases are handled: pyannote returns `None` when the model's terms aren't accepted, and `label2id` can be missing.
- **Hook fix:** the `size-guard` hook's brace matcher counted `{` inside string literals, so it now blanks quoted strings first. It still catches real oversized functions.
- **Verified live on a synthetic clip** (two Windows TTS voices, test patterns with a hard cut at 15.37 s):
  - fetch 1.3 s, audio 0.3 s.
  - transcribe: 64 words, all aligned, confidence 0.67–0.90. 308 s the first time, mostly model download; 24 s on the second clip.
  - shots found the cut at exactly 15.366667 s.
  - faces ran cleanly (0 tracks, correctly: the test patterns have no faces).
  - transcript: 11 sentences with the correct speakers, from a stand-in `diarization.json`.
  - AST: music rises from under 0.01 to 0.37 on a synthetic melody.
  - A rerun hits the cache for every finished step.
  - A VFR source is re-encoded with NVENC to 30/30 fps.
- **Not yet verified** (needs `HF_TOKEN` and real fixture videos): pyannote community-1 diarization, face tracking on real faces, and the speaker map on real footage.
