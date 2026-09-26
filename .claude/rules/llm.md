---
paths: ["packages/core/src/llm/**"]
---
# Claude integration rules
- All claude calls go through llm/index.ts (runLLM). Never spawn `claude` elsewhere.
- Prompts live in llm/prompts/*.md (plain text with {placeholders}), not inline strings.
- JSON Schemas come from Zod via z.toJSONSchema in packages/shared; validate structured_output with the same Zod schema.
- Spawn from a fresh temp dir; delete ANTHROPIC_API_KEY from env; never use --bare (it disables subscription auth).
- A prompt change must be checked with the eval (`pnpm eval`) once it exists, and the result noted in the PR.
