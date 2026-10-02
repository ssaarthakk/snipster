# Facecam per piece (Phase 6 follow-up, before the Phase 6 commit)

## 1. Goal
Stream Shorts show the streamer's real face wherever their cam is in that scene, and never show a
"cam" panel full of game or browser. This brings product-plan §9 (stream and fallback layouts) in
line with what streamers actually do: the first real job (xQc, 3 h) lost 5 of 6 Shorts because its
one fixed cam box caught a HUD, the top of his head, or a Reddit sidebar.

**What a test on 4 xQc frames showed (2026-10-02):**
- On the whole frame, the face landmarker finds nothing at 640 px *or* 1920 px: a facecam face is
  too small for the model's input.
- On full-resolution **edge tiles** (left/right 40% × top/bottom 55%) it finds his face every time:
  bottom-left on the browser, left-middle in GTA. It finds nothing in the heist scene, which has no cam.

## 2. Smallest design that works
- **Detection runs only on the chosen Shorts, at render time.** The whole stream is never scanned
  (tiles over 3 h would add over an hour to the faces step).
  - A new worker command, `camfind <video> <spans.json> <out.json>`: about 2 frames a second
    inside each span; the landmarker on the 4 edge tiles at full resolution; face boxes mapped
    back to full-frame fractions.
  - Detection only, no decisions; JSON lines like every other command.
  - About 6 Shorts × 40 s × 2 fps × 4 tiles ≈ 2,000 inferences, roughly a minute per job.
- **`edl/cam.ts` (pure) picks the cam for each piece**:
  - It is the face seen in at least half of the piece's samples, small (under 4% of the frame),
    near an edge, and steady.
  - The cam crop is built around that face.
  - **The saved cam box is a hint.** When the found face sits inside it, the saved box is used
    as drawn; otherwise the box built around the face is used.
  - **No cam face in the piece means no stream layout.** The existing rules apply instead: a
    visible face gives the single layout, and nothing gives the fallback (full frame over a
    blurred background).
- **`reframe.ts`:**
  - `Frame.streamCam: Box | null` becomes the cam samples plus the hint.
  - `frameFor` asks `camFor(frame, piece)` instead of using one box for the whole video.
- **VTuber avatars are unchanged:** anime faces aren't detected, so the saved box and the avatar
  check stay.
- **Delete `detectStreamCam`:** whole-video detection from the 640 px faces, which can't see a
  facecam. Per-piece detection replaces it.
- **Caching:** `shorts/NN.cams.json` holds `{spans, samples}` and is reused while the spans don't
  change. The review step's re-renders only re-run it for new spans.
- **The render step's version goes up by 1**, so cached Shorts render again (review and judge
  follow, because their inputs change).

## 3. Files to touch
- **Existing:**
  - `core/src/edl/reframe.ts` (Frame, `frameFor`), `core/src/steps/shorts.ts` (`loadFrame`, run
    camfind per Short, version);
  - `shared/src/analysis.ts` (`CamSamplesSchema`), `shared/src/index.ts`;
  - `worker/src/snipster_worker/cli.py`;
  - `eval/set.json` (xQc VOD 2882100152, no cam box: it is found per piece), `docs/PROGRESS.md`,
    product-plan §9 ("as built").
- **New:**
  - `core/src/edl/cam.ts` and its test;
  - `core/src/steps/camfind.ts` (worker call plus cache) and its test;
  - `worker/src/snipster_worker/camfind.py`.
- **Deleted:** `core/src/edl/stream-cam.ts` and its tests in `reframe.test.ts`.

## 4. Tests to write (first, run red)
- **`camFor`:**
  - finds the cam when a small edge face is in most of the piece's samples;
  - returns null when there is no face (a GTA scene without a cam);
  - returns null for a large or central face (a video being watched);
  - uses the saved box when the face is inside it, and the box around the face when it is
    elsewhere (xQc's browser vs GTA spots);
  - ignores a face seen in only a few samples.
- **`frameFor`:**
  - uses the stream layout only for pieces with a cam;
  - uses the fallback for a piece with no faces even when the source has a saved box;
  - an avatar source still always uses its box.
- **camfind step:** reuses `NN.cams.json` when the spans match, and runs the worker again when
  they change (fake runner).
- **Worker (pytest):** tile boxes map back to full-frame fractions (pure helper).
- **Fixtures:** recorded camfind output from the 4 xQc frames. No video files.
- **Manual check:** re-run the xQc job; Shorts 02, 03 and 06 show his face, and 04 uses the
  fallback. Re-run the CaseOh eval episode to confirm no regression.

## 5. Out of scope
- **Cam-follow:** moving the crop as the face moves inside the cam.
- **Content-aware crops** of the top panel (for example, following the video player in a browser).
- **Scanning the whole stream with tiles.**
- **Detecting anime avatars.**
- **Cleanup:** keeping the source until the reviewer-dropped Shorts are fixed.

## 6. New dependencies
None. It reuses MediaPipe's face landmarker and ffmpeg, which are already installed.
