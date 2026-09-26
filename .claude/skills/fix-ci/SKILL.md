---
name: fix-ci
description: Diagnose and fix the latest failed GitHub Actions run.
disable-model-invocation: true
---
!`gh run list --status failure --limit 1`
1. `gh run view <id> --log-failed` for the run above; find the first real error.
2. Reproduce it locally with the matching pnpm script (`pnpm lint`, `pnpm typecheck`, `pnpm test`,
   `pnpm knip`, `pnpm py:check`). If it only fails in CI, compare tool versions with mise.toml.
3. Fix the cause (never skip or loosen a check to get green), run `pnpm check`.
4. Report the cause and the fix. Do not commit or push unless the human asks.
