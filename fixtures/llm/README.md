# Recorded Claude responses

Tests never call the real `claude` CLI. They replay recordings from this folder through a fake `Runner`.

- `stream/*.jsonl`: raw `claude -p --output-format stream-json --verbose` output for the CLI wrapper
  (`packages/core/src/llm/claude-cli.ts`). `success.jsonl` was recorded from a real call on
  2026-09-26 (Claude Code 2.1.283) and trimmed of machine-specific fields. `rate-limited.jsonl` and
  `api-error.jsonl` are hand-written from the documented event shapes, because a real usage-limit
  failure can't be triggered on demand.
- `<prompt-name>.<case>.json`: the `structured_output` of a product prompt (from Phase 2 on). Tests
  wrap it into a minimal result event. Check it parses with the prompt's Zod schema before committing.

To check the real CLI by hand: `pnpm snip probe-llm` (one cheap Haiku call; prints tools, MCP
servers and plugins so isolation is visible). Re-record when the CLI output format, a prompt or a
schema changes (see the /llm-prompt skill).
