---
name: plan-feature
description: Write a one-page feature plan in docs/plans/ before implementing anything that touches more than ~3 files or adds a module.
argument-hint: "[feature name]"
---
Write `docs/plans/<YYYY-MM-DD>-<slug>.md` for: $ARGUMENTS. At most one page:
1. **Goal**: one or two sentences, linked to the docs/product-plan.md section.
2. **Smallest design that works**: data flow and the pure functions vs I/O edges. Reuse before adding.
3. **Files to touch**: existing files first, then new ones (keep package boundaries from CLAUDE.md).
4. **Tests to write**: behaviors, as "does X when Y". Which fixtures are needed.
5. **Out of scope**: what we deliberately do not build now.
6. **New dependencies**: none, or a /add-dependency justification.
Show the plan to the human and wait for approval before coding.
