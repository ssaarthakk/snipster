# Snipster

Personal desktop app + daemon that turns long videos/podcasts into vertical Shorts autonomously.
Product plan: docs/product-plan.md · Architecture: docs/architecture.md · Status: docs/PROGRESS.md

## Commands (always use these; never npm/yarn/pip)
- `pnpm check`        full gate: lint, typecheck, tests, knip, python checks
- `pnpm check:fast`   quick gate on changed files (runs automatically when you finish a turn)
- `pnpm fix`          auto-fix formatting and lint
- `pnpm test -- <pattern>`  run specific TS tests
- `uv run --directory worker pytest -k <name>`  run specific Python tests
- `pnpm dev`          start the Electron app
- `pnpm snip inspect <job id | title words>`  debug a job: log, video files, Short spans, cached steps
- Tool versions (node, pnpm, uv, gitleaks, lefthook) are pinned in mise.toml.

## Layout
- packages/shared  Zod schemas + types (single source of truth). Imports nothing internal.
- packages/core    pipeline, llm, edl, render, youtube, db. Imports shared only.
- packages/daemon  background service; owns DB + job queue.
- packages/app     Electron UI; talks to the daemon, never imports core.
- worker/          Python ML analysis; JSON lines on stdout; no business logic.

## How to work
1. Read docs/PROGRESS.md first. Work on one task at a time.
2. For anything bigger than a small fix: write a short plan in docs/plans/ (use /plan-feature).
3. Write or update tests first for pure logic; then implement.
4. Keep checks green. Run `pnpm check` before saying a task is done.
5. Before finishing a feature: run the `simplifier` subagent and apply its safe suggestions.
6. Update docs/PROGRESS.md (and an ADR for real decisions) at the end of each task.
7. Do NOT commit after small steps. Commit only when a big feature (a product phase or major feature)
   is complete and `pnpm check` passes, using /commit. One commit per feature.

## Golden rules
- KISS and YAGNI: build only what the current task needs. No speculative options or abstractions.
- DRY by the rule of three. Schemas and constants live in packages/shared.
- Plain functions, not classes (unless holding real state). Pure logic separate from I/O.
- Files ≤ 300 lines, functions ≤ 50 lines, ≤ 4 params. Split by responsibility, not by type.
- Delete before you add: reuse or remove existing code first.
- No new dependency without approval: use /add-dependency and wait for the human.
- Validate all external data (worker output, claude output, YouTube API, files) with Zod at the boundary.
- Errors: throw typed errors with context at boundaries; never swallow errors; no empty catch.
- No `any`, no non-null `!`, no `@ts-ignore`, no `# type: ignore` without a comment explaining why.
- Comments explain why, not what. No commented-out code. No TODOs without an issue number.
- Tests: behavior over internals, fixtures over mocks. Claude/YouTube calls are replayed from fixtures/llm/ and fixtures/youtube/.

## Never
- Edit lockfiles, .env files, fixtures/**/*.mp4, or .github/workflows without being asked.
- Run destructive commands (rm -rf, git reset --hard, force-push).
- Commit small steps, or write commit bodies, descriptions, or Co-Authored-By / "Generated with" lines.
  Commit message = one line, `type: summary`, max 50 characters. Nothing else.
- Call the real Claude CLI or YouTube API from tests.
- Start work from a later product phase than the one in docs/PROGRESS.md.

## Product-specific reminders
- All Claude calls go through `runLlm` (packages/core/src/llm); only `claude-cli.ts` spawns `claude`:
  temp dir, ANTHROPIC_API_KEY removed, prompt on stdin, isolation flags (ADR-0005). Keep it that way.
- Claude returns sentence/word indices, never timestamps or crop geometry; code compiles the EDL intent (ADR-0004).
- Every pipeline step writes to jobs/<id>/ with a manifest, is skipped when inputs are unchanged, and is resumable.
- The worker speaks JSON lines on stdout (progress | log | result | error), validated with shared schemas.
- Never start jobs from sources where allowed=false. Shorts already made still post (ADR-0012).
