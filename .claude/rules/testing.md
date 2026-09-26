---
paths: ["**/*.test.ts", "**/*.test.tsx", "worker/tests/**"]
---
# Testing rules
- Name tests "does X when Y". One behavior per test.
- Arrange data with small builders in the test file; share builders only after the third use.
- No mocking of internal modules. Replace only process boundaries (claude, youtube, ffmpeg) via the injected runner.
- Recorded fixtures: fixtures/llm/*.json (claude structured_output), fixtures/youtube/*.json.
- Render tests compare durations and frame hashes against golden files in fixtures/golden/.
