# 0002. Toolchain: TypeScript + Biome + pnpm + uv, pinned by mise

Date: 2026-09-26 · Status: accepted

## Context
Claude Code writes most of the code; fast, strict feedback keeps it small and correct.

## Decision
Node 24 LTS, pnpm workspaces, strict TypeScript (`erasableSyntaxOnly`, Node runs `.ts` scripts directly),
Biome (lint + format), Vitest, Zod, knip. Python 3.12 via uv with Ruff, Pyright (strict), pytest.
mise pins node, pnpm, uv, gitleaks and lefthook in mise.toml; lefthook runs the git hooks.

## Consequences
- One command surface (`pnpm check`) for humans, Claude, and CI.
- Adapted from the setup plan: gitleaks `protect` is deprecated, so hooks and CI use `gitleaks git`;
  pnpm 11+ replaced `onlyBuiltDependencies` with `allowBuilds`; electron-vite 5 pins the app to Vite 7.
