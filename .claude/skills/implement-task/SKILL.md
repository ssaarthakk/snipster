---
name: implement-task
description: Implement the next task from docs/PROGRESS.md end to end.
disable-model-invocation: true
argument-hint: "[optional task name]"
---
1. Read docs/PROGRESS.md and the relevant section of docs/product-plan.md. Task: $ARGUMENTS (or the next unchecked task).
2. If the task touches more than ~3 files or adds a module, run /plan-feature and show me the plan before coding.
3. Write failing tests for the pure logic first. Then implement the smallest version that passes.
4. Run `pnpm check`. Fix everything.
5. Ask the simplifier subagent to review the diff; apply safe suggestions; run `pnpm check` again.
6. Update docs/PROGRESS.md (check the task, add a one-line log entry, set the next task). ADR if a real decision was made.
7. Do not commit. Tell the human the task is done. If this task completes a big feature
   (a whole product phase or major feature), say so and suggest running /commit.
