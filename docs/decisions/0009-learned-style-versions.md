# 0009. Learned style versions live in the database; checked-in profiles stay the base

Date: 2026-10-03 · Status: accepted

## Context
Phase 8 has each channel learn its style from its own Shorts' first-week YouTube Analytics. The niche
profiles in `styles/*.profile.json` (ADR-0007) are checked in so evals are reproducible, and they're
built from other channels' Shorts. A live call on 2026-10-03 showed the existing `youtube.readonly`
login can read Analytics for the channel's own videos, with all six metrics in one query.

## Decision
- **Where versions live:** learned versions go in the `style_versions` table, one active per niche.
  New jobs use the active version, or the checked-in profile when none is active. Each job records
  which version it used.
- **Unchanged:** the CLI and `pnpm eval` keep reading the checked-in files.
- **What a run changes:** a learning run rewrites only Claude's part of the profile (moment types,
  hook and title patterns, notes, and examples from the channel's winners). The measured pacing stays.
- **Labels:** each Short's numbers cover its first 7 Pacific days and are final at day 10. The top
  and bottom quarters by average view percentage (then engaged views) are the winners and losers,
  over the latest 60 final Shorts.
- **When it learns:** at 20 or more final Shorts, at most weekly, and only after 5 new ones (or on
  Learn now).
- **No extra login:** no new OAuth scope is requested.

## Consequences
- Rollback is a database switch. Deleting the database falls back to the checked-in profiles.
- Learned profiles aren't in git, so the eval doesn't measure them. The live check is each version's
  average view percentage on the Stats screen.
