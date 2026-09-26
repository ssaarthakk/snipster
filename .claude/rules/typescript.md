---
paths: ["packages/**/*.ts", "packages/**/*.tsx", "scripts/**/*.ts"]
---
# TypeScript rules
- Named exports only; no default exports (except where a framework requires it).
- Types from Zod: `type X = z.infer<typeof XSchema>`; never duplicate a type by hand.
- Prefer `readonly` data and returning new objects over mutation.
- Use `node:` imports for built-ins. Async/await, no callbacks, no `.then` chains.
- Relative imports use the `.ts` extension (Node runs TypeScript directly via type stripping).
- Spawn external processes only through core/src/proc.ts (one wrapper: timeouts, logs, errors).
- One module = one responsibility. If a file needs "and" to describe it, split it.
