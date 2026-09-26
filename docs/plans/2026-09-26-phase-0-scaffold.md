# Phase 0 – Scaffold

## Goal
Build the skeleton every later phase plugs into (product-plan §4, §7, §12.7, §14):
- a daemon that owns SQLite and a local API;
- one isolated Claude entry point;
- startup checks;
- a cached step runner;
- an app screen that shows daemon status.

## Smallest design that works
**Pure logic** (unit-tested): arg building, stream parsing, check parsing, manifest comparison, migrations, API routing. **I/O edges:** `proc.ts`, `node:sqlite`, `node:http`, `fs`.

- **shared:**
  - `job.ts`: `StepStatus` (pending | running | done | failed | waiting_for_quota), `StepState`, `Job`.
  - `checks.ts`: `CheckResult` {name, ok, required, detail}.
  - `api.ts`: `StatusResponse`, `JobsResponse`, `CreateJobRequest`.
  - `settings.ts`: only the per-step `model`/`effort` defaults that `runLlm` uses.
- **core/proc.ts:** implement `runProcess: Runner` (`spawn` without a shell; `input` goes to stdin; kill on timeout; env passed as given).
- **core/db:**
  - `openDb(path)` with migrations tracked by `PRAGMA user_version`.
  - Phase 0 tables: `jobs` and `llm_calls` only. Later phases add their own tables.
  - Queries: `insertJob`, `listJobs`, `getJob`, `setStepState`, `recordLlmCall`.
- **core/llm:**
  - `claude-cli.ts`: `buildArgs(opts)` (ADR-0005 flags), `parseStream(stdout)` → {init, retries, result}, `runClaudeCli(opts, run)`.
  - `index.ts`: `runLlm({ step, schema, systemPrompt, prompt, imagesDir? }, deps)`. It:
    - sends the prompt on stdin, strips `ANTHROPIC_API_KEY`, and uses a temp cwd;
    - returns the validated result, with one repair retry on a Zod failure;
    - throws `QuotaError` on a rate-limit/billing signal, and `LlmError` otherwise.
- **core/checks:**
  - Required: `claude --version`, `claude auth status`, `ffmpeg -version` (major ≥ 8, plus `ass` in `-filters`), yt-dlp, Deno, uv worker env (`snipster-worker noop`).
  - Optional: `h264_nvenc` encoder, `nvidia-smi` GPU, `HF_TOKEN` set (checks presence only; never reads `.env`).
- **core/jobs:**
  - `runSteps(job, steps, deps)`. A step is `{ name, version, inputs(jobDir), params, run(ctx) }`.
  - The manifest is `manifests/<step>.json` = sha256(params + version + prompt hash) plus each input file's size + mtime. Content hashes of multi-GB videos are too slow.
  - A matching manifest skips the step. `QuotaError` → `waiting_for_quota`; any other error → `failed` with context.
- **daemon:**
  - `main.ts`: data dir = `SNIPSTER_HOME` or `%LOCALAPPDATA%\Snipster`. Opens the DB, listens on `127.0.0.1:0`, and writes `daemon.json` {port, token, pid}.
  - `api.ts`: `GET /status` (checks), `GET /jobs`, `POST /jobs` {url} (enqueue only; there are no steps yet), all behind a bearer token.
  - `cli.ts` + root script `pnpm snip`: `snip checks` and `snip probe-llm`.
  - `probe-llm` makes the manual hello-world schema call and prints the `init` event's tools, MCP servers and plugins, to verify isolation.
- **app:**
  - `main/daemon-client.ts`: reads `daemon.json`, starts the daemon if it's missing or stale, then fetches.
  - An IPC `status` handler, the preload `api.status()`, and a renderer Status screen listing the checks.
  - Replaces the ping demo (delete before add).

## Files to touch
- **Existing:**
  - `packages/core/src/proc.ts` and `index.ts`
  - `packages/shared/src/index.ts`
  - the package.json files of core, daemon and app (workspace deps)
  - root `package.json` (`snip` script)
  - `packages/app/src/main/index.ts`, `preload/api.ts`, `preload/index.ts`, `renderer/src/App.tsx`
  - remove `packages/app/src/main/ping.ts` and its test
- **New:**
  - `shared/src/{job,checks,api,settings}.ts`
  - `core/src/db/{open,migrations,queries}.ts`
  - `core/src/llm/{index,claude-cli,errors}.ts`
  - `core/src/checks/index.ts`
  - `core/src/jobs/{runner,manifest}.ts`
  - `daemon/src/{main,api,cli,paths}.ts`
  - `app/src/main/daemon-client.ts`
  - `fixtures/llm/hello/*.jsonl` (a recorded stream)

## Tests to write
- **runProcess:** returns code, stdout and stderr; passes `input` to stdin; kills the process and rejects on timeout. Tests use real `node -e` children.
- **buildArgs:** never puts the prompt in argv. Adds `Read` + `--add-dir` only when `imagesDir` is set. Always includes the isolation flags.
- **parseStream:** extracts `structured_output`, `usage` and the init tools, and flags `api_retry` rate-limit events.
- **runLlm:**
  - returns parsed output from a recorded stream;
  - retries once on a schema mismatch, then throws `LlmError`;
  - throws `QuotaError` on a rate-limit stream;
  - strips `ANTHROPIC_API_KEY` from the env it passes.
- **Checks:** parse the recorded outputs of each tool, including missing and old versions. Optional checks never fail the overall result.
- **Migrations:** apply once and are idempotent. Job queries round-trip. `setStepState` persists.
- **runSteps:**
  - skips a step whose manifest matches;
  - reruns it when params, version or an input file changes;
  - marks `waiting_for_quota` on `QuotaError`;
  - resumes after the last completed step.
- **API:** 401 without the token; `POST /jobs` validates the body; `GET /status` returns the checks.

## Out of scope
Real pipeline steps, the queue loop, SSE, RSS, scheduler, tray, settings UI, and the other DB tables (each arrives with its phase). `SNIPSTER_LLM=api`.

## New dependencies
No new packages. Existing workspace dependencies are wired into more packages:
- core adds `zod` (same pinned 4.6.5, already in the lockfile) and `@snipster/shared`;
- daemon adds `@snipster/core` and `@snipster/shared`;
- app adds `@snipster/shared`.

These change `pnpm-lock.yaml` through `pnpm install`, which needs your approval.

## Verification
- `pnpm check` passes.
- `pnpm snip checks` shows real results on this machine. yt-dlp and Deno show as missing until you install them.
- `pnpm snip probe-llm` returns the hello object, and the init event shows no MCP servers or plugins and only the requested tools.
- `pnpm dev` shows the Status screen through the daemon.

## As built (differences from this plan)
- **Deferred (YAGNI):** `shared/settings.ts` (`runLlm` takes `model`/`effort`; defaults are opus/high), and the `llm_calls` table with `recordLlmCall` (Phase 2 adds them together with the first Claude steps).
- **File layout:** checks live in one file, `core/src/checks.ts`, and the runner is `core/src/jobs/{manifest,run-steps}.ts`.
- **Isolation:** needs `--setting-sources project`; without it the user's PostHog plugin and its hook loaded.
- **Schemas:** JSON Schemas are generated as draft-07, because the CLI rejects draft 2020-12.
- **Quota signal:** the stream's `rate_limit_event` is the main quota signal (see ADR-0005).
- **HF token:** the check is `required`, because diarization can't run without it.
- **Race fix:** React runs effects twice in dev, so concurrent status calls in the app now share one daemon start.
