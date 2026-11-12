# Porting from openshorts: comparison and what we take

openshorts (https://github.com/mutonby/openshorts, MIT) is an open-source tool that turns long videos
into Shorts. We read its whole pipeline on 2026-11-12 and compared it with ours for gaming streams.
The features we port are **13g–13l** in `docs/plans/2026-11-09-phase-13-gta-launch.md`. They ship in
installer 1.7.0 before the GTA 6 launch (Nov 19). 1.6.0 stays as the fallback.

**Credit:** the motion-centred crop, the tripod camera, the beat punch-in, the caption pop and the
saved Twitch-clip slots are ideas and constants from openshorts (MIT): `screencast_layout.py`
`wide_action_centre`, `reframe_v2.py` `SmoothedCameraman`, `punch_in.py`, `subtitles.py` and
`twitch_signals.py` `promote_hot_windows`. We rewrote them in TypeScript and copied no code.

**User decisions (2026-11-12):**
- Focus on gaming streams. Podcasts come later.
- New dependencies are OK only if they are worth it and run on the laptop. None are needed.
- Captions pop on action Shorts only.
- Build now and ship 1.7.0 by Nov 18.

## Verdict: openshorts is not better overall
openshorts is ahead at four stages, and those four are what we port. We are ahead at the rest.

| Stage | openshorts | Snipster | Better |
|---|---|---|---|
| Finding moments | Gemini flash-lite reads the transcript only. Two passes: score ~90 s windows, then detail. At most ~12 clips. | AST game sounds, loudness, diarization, Twitch clips, 3 lenses, merge, a Swiss tournament, a learned style | **Ours** |
| Twitch viewer clips | Saves a third of the shortlist slots for the most-clipped windows | Tags only. Claude may ignore them, and merge may drop them | **Theirs** (small) → 13h |
| Clip edges | The LLM gives timestamps, snapped to words ±1.5 s | Word indices, jump cuts, filler removal, cause-first lead-in | **Ours** |
| Facecam and layouts | Geometric INSET detector. Screencast layouts only when switched on by hand | camfind, director, game-first panel, steadying | **Ours** |
| Following the action | Column frame-diff motion that ignores a still HUD, and a "tripod" camera: deadzone, capped pan speed, jump confirm, reset on scene cuts | One still crop per scene (at most 6 scenes) | **Theirs** (big: the game-first panel shows only ~45% of the frame's width) → 13i |
| Frame rate and resolution | Keeps the source fps (60). Capped at 1080p | Forces 30 fps. Capped at 1080p | **Theirs** for fps → 13g (we also raise the cap to 1440p) |
| Zoom | Animated 1.12× punch-in on audio peaks | A still 1.0/1.1 zoom that swaps per piece | **Theirs** → 13j |
| Captions | Per-word pop (90%→108% in 110 ms), uppercase | Clean: Montserrat, spoken word in yellow, no motion | **Theirs** for action Shorts → 13k |
| Render | 3–4 lossy encodes per clip | One ffmpeg graph, one encode, two-pass loudnorm | **Ours** |
| QA, posting and learning | File-size check only. Posts through Upload-Post. Analytics are only shown | Review and judge with images, a planner, a learner, rollback | **Ours** |

## Not porting, and why
- **LLM timestamps:** ADR-0004 says Claude returns indices.
- **faster-whisper `small` or Parakeet:** we run WhisperX large-v3-turbo.
- **The size-based SpeakerTracker:** we match mouths to diarization.
- **Gemini layout picker and INSET detector:** camfind and the director already cover these.
- **TransNetV2 scene cuts:** streams have few hard cuts, so scdet is enough. Revisit for podcasts.
- **YOLO person fallback:** revisit for podcasts.
- **Burned-subtitle crop, AI-editor flashes and B&W, UGC/TTS generator, Upload-Post:** not needed for gaming Shorts.
- **Vision fallback:** it only fires when the whole source has under 5 words a minute, so it doesn't find silent plays in a chatty stream.

## Gaps these ports don't close
- Discovery can't see the picture, so silent plays are missed.
- The eval has only one gaming baseline.
- 13a–13e haven't run on real GTA footage yet.
