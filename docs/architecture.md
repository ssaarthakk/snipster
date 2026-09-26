# Architecture

Snipster is a personal desktop app plus a background daemon that turns long videos and podcasts
into vertical Shorts. This page covers structure only; details of each pipeline step are in
docs/product-plan.md (§4–§7).

```
┌──────────────┐  IPC/HTTP   ┌──────────────┐  JSON lines  ┌────────────────┐
│ packages/app │ ──────────▶ │ packages/    │ ◀─────────── │ worker/ (Py)   │
│ Electron UI  │             │ daemon       │   (stdout)   │ ML analysis    │
└──────┬───────┘             │ DB + queue   │              └────────────────┘
       │                     └──────┬───────┘
       │                            │ imports
       │                     ┌──────▼───────┐    spawns via core/src/proc.ts
       │                     │ packages/core│ ──▶ claude -p, yt-dlp, ffmpeg, worker
       │                     └──────┬───────┘
       │        imports             │ imports
       └──────────────▶ ┌───────────▼──┐
                        │packages/shared│  Zod schemas + types (single source of truth)
                        └──────────────┘
```

## Package boundaries (enforced by Biome `noRestrictedImports` in biome.json)
- `shared` imports nothing internal.
- `core` imports only `shared`.
- `daemon` imports `core` and `shared`.
- `app` imports `shared` only; it talks to the daemon over IPC/HTTP, never to `core` directly.
- `worker` communicates only through JSON lines on stdout, validated in `core` with Zod schemas from `shared`.

## Runtime
- **Daemon:**
  - runs under the mise-pinned Node (not Electron);
  - is the only process that opens SQLite (`node:sqlite`) and runs jobs;
  - serves a local HTTP API + SSE progress stream on 127.0.0.1, guarded by a random token stored in the app-data dir.
- **App:** the main process starts the daemon if it isn't running and proxies its API. The renderer reaches it only through the typed preload bridge.
- **Job flow:**
  1. The API or RSS enqueues a job.
  2. The step runner (`core/jobs`) runs S1–S12 in order.
  3. Each step writes `jobs/<id>/…` plus a manifest (hashes of inputs + params + step version + prompt hash) and is skipped when the manifest matches.
  4. Step state lives in `jobs.step_states`, so a restart resumes from the last completed step.
- **Claude:**
  - `core/llm/runLlm` → `claude-cli.ts` (ADR-0005);
  - `QuotaError` puts Claude steps in `waiting_for_quota` while local steps keep running.
- **Worker:**
  - one subcommand per analysis, one process per model (VRAM is freed on exit);
  - progress and results go out as JSON lines on stdout, validated with `WorkerLineSchema`.
- **Editing:** Claude's EDL intent (word indices) → `edl/compile.ts` + `edl/reframe.ts` → render EDL → `render/` → ffmpeg (ADR-0004).

## Key decisions
- The daemon owns the database and job queue; the app is a client ([ADR-0001](decisions/0001-daemon-owns-db.md)).
- Toolchain: TypeScript + Biome + pnpm + uv, pinned by mise ([ADR-0002](decisions/0002-toolchain.md)).
- Claude is called through the CLI as a subprocess, not the Agent SDK ([ADR-0003](decisions/0003-claude-via-cli.md)),
  isolated as described in [ADR-0005](decisions/0005-claude-cli-invocation.md).
- Claude writes an EDL intent keyed by word indices; code compiles and reframes ([ADR-0004](decisions/0004-edl-intent-word-indices.md)).
- Media/ML stack: node:sqlite, system ffmpeg, WhisperX + community-1, MediaPipe Tasks, AST, ffmpeg scdet ([ADR-0006](decisions/0006-media-ml-stack.md)).
