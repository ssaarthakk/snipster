---
name: simplify
description: Shrink a path without changing behavior, using knip and the simplifier subagent.
disable-model-invocation: true
argument-hint: "[path, e.g. packages/core]"
---
Target: $ARGUMENTS (default: the current diff).
1. Run `pnpm knip` and note unused files, exports, and dependencies in the target.
2. Ask the `simplifier` subagent to review the target.
3. Apply only safe changes: deletions of unused code, merging true duplicates, inlining one-use wrappers.
   Anything that changes behavior or public API: list it for the human instead.
4. Run `pnpm check`. Report lines removed and what you left for the human.
