# 0003. Call Claude through the CLI, not the Agent SDK

Date: 2026-09-26 · Status: accepted (amended by ADR-0005)

## Context
The product needs structured LLM output and runs on the owner's Claude subscription.

## Decision
`core` spawns `claude -p --json-schema ...` through the single process wrapper (core/src/proc.ts),
from a fresh temp dir with `ANTHROPIC_API_KEY` removed from the environment (so subscription auth is used).
Schemas come from Zod via `z.toJSONSchema`; responses are validated with the same schema.

## Consequences
- No API key billing and no SDK dependency; tests replay recorded outputs from fixtures/llm/.
- Depends on the local Claude Code install and its CLI flags; flag changes need an ADR update.
