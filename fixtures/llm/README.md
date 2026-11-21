# Recorded Claude responses

Tests never call the real `claude` CLI. They replay recordings from this folder through a fake `Runner`.

- `stream/*.jsonl`: raw `claude -p --output-format stream-json --verbose` output for the CLI wrapper
  (`packages/core/src/llm/claude-cli.ts`). `success.jsonl` was recorded from a real call on
  2026-09-26 (Claude Code 2.1.283) and trimmed of machine-specific fields. `rate-limited.jsonl` and
  `api-error.jsonl` are hand-written from the documented event shapes, because a real usage-limit
  failure can't be triggered on demand.
- `<prompt-name>.<case>.json`: the `structured_output` of a product prompt (from Phase 2 on). Tests
  wrap it into a minimal result event. Check it parses with the prompt's Zod schema before committing.
  - `discover-story.podcast.json`: the story pass on Huberman × Goggins (2026-09-27, Opus 5.5),
    trimmed to 3 of 20 candidates.
  - `rank.round.json`: the first tournament call of the same run (8 pairs).
  - `grade.game-stream.json`: the grade step on a 4-moment Five Nights at Freddy's VTuber stream
    (2026-11-17, Opus 5.5): 0 strong, 2 maybe, 2 weak.
  - `design.game-stream.json`: one design call with narration (16a) on a LIRIK stream about
    Phantom Blade Zero (2026-11-17, Opus 5.5, every ranked moment graded strong for the recording):
    a start line and an end line. Re-recorded 2026-11-18 for the hook scorer and formats (16c, 16d): 3 `hookOptions`, a "single".
  - `compile.streamers.json`: one compilation pick (16e) from 10 real Shorts of 5 streams (2026-11-18,
    Opus 5.5): a Top 5 ranking with a narration line per clip. `compile.streamers.candidates.json`
    holds the 5 picked Shorts' words (streamer names replaced), which the schema checks the indices against.
  - `look.gta-silent.json`: one look (17d) at 13 tiles of a mostly silent moment in a GTA 6 live cut
    (2026-11-21, Opus 5.5): the map, a wrecked SUV and phone texts; it saw no payoff.
  - `packages/core/src/llm/recorded.test.ts` checks they still match their schemas.

To check the real CLI by hand: `pnpm snip probe-llm` (one cheap Haiku call; prints tools, MCP
servers and plugins so isolation is visible). Re-record when the CLI output format, a prompt or a
schema changes (see the /llm-prompt skill).
