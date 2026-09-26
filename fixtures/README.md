# Fixtures

- Test media must be your own content (no third-party videos), each file ≤ 20 MB.
- `*.mp4` and `*.wav` are tracked with Git LFS (see .gitattributes). CI does not fetch LFS files,
  so tests that need them are marked heavy or skipped in CI.
- `llm/`: recorded Claude `structured_output` JSON (see llm/README.md).
- `youtube/`: recorded YouTube API responses.
- `golden/`: expected render outputs (durations, frame hashes). Human-managed; Claude must not edit.
