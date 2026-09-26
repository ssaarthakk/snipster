# Architecture

Snipster is a personal desktop app plus a background daemon that turns long videos and podcasts
into vertical Shorts. This page covers structure only; details of each pipeline step belong in
docs/product-plan.md (placeholder until the real plan is added).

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

## Key decisions
- The daemon owns the database and job queue; the app is a client ([ADR-0001](decisions/0001-daemon-owns-db.md)).
- Toolchain: TypeScript + Biome + pnpm + uv, pinned by mise ([ADR-0002](decisions/0002-toolchain.md)).
- Claude is called through the CLI as a subprocess, not the Agent SDK ([ADR-0003](decisions/0003-claude-via-cli.md)).
