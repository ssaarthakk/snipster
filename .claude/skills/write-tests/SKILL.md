---
name: write-tests
description: Use when writing or changing tests (Vitest or pytest). Applies the project's testing conventions.
---
Follow .claude/rules/testing.md. In short:
- Test behavior through public functions: inputs → outputs. Name tests "does X when Y"; one behavior each.
- Pure logic: plain unit tests with small builders local to the test file (share only after the 3rd use).
- Process boundaries (claude, yt-dlp, ffmpeg, worker): inject a fake `Runner` (packages/core/src/proc.ts)
  that replays recorded outputs from fixtures/llm/ or fixtures/youtube/. Never mock internal modules.
- Render outputs: compare durations and frame hashes against fixtures/golden/ (never edit goldens by hand).
- Python: pytest in worker/tests; mark GPU/ML tests `@pytest.mark.heavy`.
- Run the narrowest command first (`pnpm test -- <pattern>`, `uv run --directory worker pytest -k <name>`),
  then `pnpm check:fast`.
