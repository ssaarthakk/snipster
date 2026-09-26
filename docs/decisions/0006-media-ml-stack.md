# 0006. Media and ML stack

Date: 2026-09-26 · Status: accepted

## Context
The original plan listed better-sqlite3, cross-spawn, node-cron, ffmpeg-static, Light-ASD, YAMNet and DeepFilterNet.
Target machine: Windows 11, RTX 4050 Laptop (6 GB VRAM), 16 GB RAM, Python 3.12, and ffmpeg 8.1 (full build) already installed.
State of those tools as of September 2026:
- **YAMNet:** TensorFlow has had no native-Windows GPU support since 2.11.
- **DeepFilterNet:** the last release was in August 2024, and it breaks on torchaudio 2.8+.
- **Light-ASD and LR-ASD:** unpackaged research code with no licence file.
- **MediaPipe:** removed `mp.solutions`; the Tasks API replaces it.
- **yt-dlp:** needs Deno for YouTube.
- **YouTube OAuth:** apps left in "Testing" issue refresh tokens that expire after 7 days.

## Decision
- **Node:**
  - `node:sqlite` in the daemon (plain Node, no native rebuild), with better-sqlite3 as the fallback if its API shifts;
  - `child_process` through `core/src/proc.ts`;
  - `setTimeout` scheduling;
  - the system ffmpeg, checked at startup (8.x, libass, NVENC; libx264 fallback).
  - No new npm dependencies through Phase 5.
- **Python (optional `ml` dependency group):**
  - WhisperX with faster-whisper `large-v3-turbo` and pyannote `speaker-diarization-community-1`;
  - PySceneDetect;
  - MediaPipe Tasks `FaceLandmarker`;
  - `panns-inference`;
  - torch cu128 from an explicit uv index.
  - Versions are pinned exactly. CI and unit tests run without the `ml` group, using recorded JSON fixtures.
- **Speaker → face mapping v1:** diarization turns × mouth-blendshape activity per face track. Vendor LR-ASD only if the eval shows a wrong-person rate above 5%.
- **Denoise:** ffmpeg `afftdn`/`arnndn`, only when the measured noise floor is high.
- **One model per worker process:** each subcommand exits and frees VRAM. Everything falls back to CPU automatically.
- **System tools:** yt-dlp and Deno come from winget, not mise, so yt-dlp can self-update. Both are covered by startup checks.

## Consequences
- One ML framework (torch), and no abandoned dependencies.
- Speaker mapping is weaker than full active-speaker detection on crowded or wide shots, and the eval measures that gap.
- The torch/ctranslate2/cuDNN chain must be installed and verified first in Phase 1.
