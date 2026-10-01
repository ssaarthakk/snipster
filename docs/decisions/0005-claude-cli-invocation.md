# 0005. How `claude -p` is invoked and isolated

Date: 2026-09-26 · Status: accepted (amends ADR-0003)

## Context
Checked against `claude --help` (2.1.283) and the headless-mode docs:
- **Command-line limit:** Windows limits a command line to about 32K characters, and a transcript is around 100K. Passing the prompt in argv fails.
- **A temp cwd doesn't isolate the call.** User settings, plugins, MCP servers, hooks and the user CLAUDE.md still load.
- **`--bare` can't be used.** It would isolate the call, but it accepts only `ANTHROPIC_API_KEY` and never reads subscription (OAuth) credentials.
- **The CLI has no documented way to send inline images.** Images go through the Read tool.
- **Quota signal:** `stream-json` output carries `system/api_retry` events whose `error` category (`rate_limit`, `billing_error`, …) is a machine-readable quota signal.

## Decision
`core/src/llm/claude-cli.ts` is the only place that spawns `claude`. Product code calls it through `runLlm`; the one exception is the manual `pnpm snip probe-llm`, which calls `runClaudeCli` directly because it prints the `init` event:
- **Prompt:** on stdin; argv carries only flags.
- **Flags:**
  - `-p --output-format stream-json --verbose --json-schema <Zod → JSON Schema, draft-07>`
  - `--model <step setting> --effort <step setting>`
  - `--system-prompt-file <temp dir>/system-prompt.md` (was `--system-prompt <ours>`; see the amendment)
  - `--tools ""` (or `Read` for image review, with `--add-dir <review dir>`)
  - `--setting-sources project --strict-mcp-config --disable-slash-commands --no-session-persistence --max-turns <n>`
- **Process:** cwd is a fresh temp dir; env is `process.env` without `ANTHROPIC_API_KEY`.
- **Output:** the result is `structured_output` from the final `result` event, re-validated with the same Zod schema, with one repair retry.
- **Errors:** a `rate_limit_event` with status `rejected`, `api_error_status` 429, or `api_retry` errors `rate_limit`/`billing_error` raise `QuotaError`. Error-text regexes are only a fallback.
- **Verification** (Phase 0, 2026-09-26, `pnpm snip probe-llm`):
  - Without `--setting-sources project`, the user-level PostHog plugin loaded and its SessionEnd hook ran; with it, only built-in plugins (`agents-md`, `telemetry`) load.
  - Tools = `[StructuredOutput]`, no MCP servers, about 1.3K input tokens per call.
  - The CLI rejects Zod's default draft 2020-12 schema (`no schema with key or ref`), so schemas are generated with `target: 'draft-7'`.
  - The stream includes a `rate_limit_event` with the status and utilisation of the 5-hour and 7-day windows.

## Amendment (Phase 5, 2026-09-30): system prompt from a file
- `--system-prompt-file` replaces `--system-prompt`. Claude Code 2.1.285 lists it in the `--help` text of `--bare`, though not as its own flag.
- **Why:**
  - A system prompt passed in argv hits Windows' ~32K command-line limit.
  - More importantly, Claude caches the system prompt **across calls**. A probe with three Haiku calls sharing a ~31K-token system prompt file showed:
    - call 1: cache write 31.5K;
    - calls 2 and 3: cache read 62K and 31K.
- **Discovery uses this:** the video info and tagged transcript go in the system prompt, and only the lens and speaker task go in the stdin prompt. The three passes over one video share the transcript, so passes 2 and 3 read it from the cache instead of paying for it again. The cache lives about 5 minutes, and the passes run back to back.

## Consequences
- Much smaller context per call. Calls are reproducible, and the user's personal Claude Code setup can't leak into them.
- Flags depend on the Claude Code version. Re-check `claude --help` after updates and amend this ADR.
- Tests never spawn the CLI; they replay recorded streams from `fixtures/llm/`.
