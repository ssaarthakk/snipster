---
name: adr
description: Record an architecture decision in docs/decisions/ when a real, lasting decision was made.
argument-hint: "[decision title]"
---
1. Next number: highest `docs/decisions/NNNN-*.md` + 1, zero-padded to 4 digits.
2. Create `docs/decisions/NNNN-<slug>.md` for: $ARGUMENTS. At most 20 lines:
   `# NNNN. <Title>`, `Date: YYYY-MM-DD`, `Status: accepted`,
   then `## Context`, `## Decision`, `## Consequences` (a few lines each).
3. If it replaces an earlier ADR, set that one's status to `superseded by NNNN`.
4. Add a one-line entry to the log in docs/PROGRESS.md.
