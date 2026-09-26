---
name: commit
description: Commit a completed big feature (a product phase or major feature). Only run when the human asks.
disable-model-invocation: true
argument-hint: "[short summary]"
---
!`git status --porcelain`
!`git diff --stat`
1. Confirm the changes form one complete big feature. If the work is partial, stop and say so.
2. Make sure docs/PROGRESS.md is updated (it goes into the same commit). Run `pnpm check`; fix failures first.
3. Message: ONE line only, `type: summary`, max 50 characters, e.g. `feat: add moment ranking`.
   Types: feat, fix, refactor, perf, test, docs, chore, ci. No body, no description,
   no Co-Authored-By, no "Generated with" line.
4. `git add -A` and `git commit -m "<message>"`. Never use --no-verify.
