# Fixtures

- Test media must be your own content (no third-party videos), each file ≤ 20 MB.
- `*.mp4` and `*.wav` are tracked with Git LFS (see .gitattributes). CI does not fetch LFS files,
  so tests that need them are marked heavy or skipped in CI.
- `llm/`: recorded Claude `structured_output` JSON (see llm/README.md).
- `youtube/`, `twitch/`, `feeds/`: YouTube Data API, Twitch Helix and YouTube RSS responses.
  First written from the documented response shapes (2026-10-03, Phase 7, before any live call);
  replace each with a recorded response once the real API has answered it.
  `youtube/analytics-*.json` (Phase 8): `analytics-video.json` has the same shape as a live
  Analytics answer recorded on 2026-10-03 (same column names and order); its numbers are invented.
  `analytics-forbidden.json` and `analytics-disabled.json` follow Google's documented error shape.
- `kick/` (Phase 14): Kick's website API (`kick.com/api/v2/channels/<slug>`, `/videos`, `/clips`).
  Field names and value types come from live answers recorded on 2026-11-12, trimmed; the values
  are made up.
- `golden/`: expected render outputs (durations, frame hashes). Human-managed; Claude must not edit.
