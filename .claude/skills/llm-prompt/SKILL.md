---
name: llm-prompt
description: Use when changing a product prompt or the structured output schema that Claude returns.
---
Follow .claude/rules/llm.md.
1. Edit the prompt in packages/core/src/llm/prompts/*.md (never inline strings).
2. If the output shape changes, change the Zod schema in packages/shared (the JSON Schema is derived
   with z.toJSONSchema) and every consumer. No hand-written duplicate types.
3. Record a new fixture: run the real call once through the recording script, save the
   `structured_output` JSON in fixtures/llm/ (see fixtures/llm/README.md). Tests replay it.
4. Run `pnpm check`, then the eval (`pnpm eval`, once it exists). Note the eval result in docs/PROGRESS.md
   and in the PR description.
