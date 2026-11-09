---
name: feature
description: Build the next unticked feature of the current phase plan, end to end.
disable-model-invocation: true
argument-hint: "[optional feature id, e.g. 13b]"
---
!`grep -m1 -A1 '^## Current phase' docs/PROGRESS.md`
1. The line above names the current phase plan in docs/plans/. Open it. The feature is $ARGUMENTS,
   or the first `### [ ]` heading. If an earlier feature is still unticked, or every feature is
   ticked, stop and say so.
2. Use the `senior-engineer` skill. The plan already exists: do not run /plan-feature. Read every
   file and line the feature names. If the code no longer matches the plan, stop and tell me what
   differs before coding.
3. Tests first for pure logic (/write-tests), then the smallest version that passes. Prompt or
   output-schema changes go through /llm-prompt; a new dependency through /add-dependency; external
   API fields are checked with the researcher subagent.
4. Run `pnpm check` and fix everything. Ask the simplifier subagent to review the diff, apply its
   safe suggestions, and run `pnpm check` again.
5. Tick the heading (`### [ ]` to `### [x]`). In docs/PROGRESS.md add a short log entry and set
   "Next:" to the next unticked feature. ADR if a real decision was made.
6. Do not commit. Tell me the feature is done and suggest /commit (one commit per feature).
