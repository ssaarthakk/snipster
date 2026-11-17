# A quality bar instead of a fixed Shorts count (gaming streams)

## Goal
Make only the Shorts likely to perform, not the best `shortsPerVideo` (6) of every VOD: a dull VOD
gives 0–1, a wild one up to the cap. Scored on what works for gaming Shorts (product-plan §6 S7–S8,
§13). Research: docs/research/2026-11-17-gaming-shorts.md (written with this plan).

Honest limit: the research is mostly clipping-vendor blogs. No independent data ranks GTA moment
types or lengths, and YouTube publishes no thresholds. The rubric is a starting heuristic; our own
channel's viewed-vs-swiped and average % viewed decide it later.

## Smallest design that works
Today: discover → merge (16) → rank (pairwise tournament, *relative*) → design the top 6 → … →
judge (gate, `postsPerVideo` cap). Every VOD yields 6, however weak its best moment.

1. **A new `grade` step after `rank`** (one Claude call over the ranked 16, `runLlm`, Zod output):
   each candidate gets `grade: strong | maybe | weak`, `kind: chaos | reaction | rp | clutch | other`
   and a one-line reason. It's absolute: "would this beat a typical gaming Short in the feed?"
   Prompt `grade-system.md`, built from the research's rubric:
   - a readable payoff within ~4 s of the setup, and the clip can end on the reaction;
   - physics/chaos and a facecam surprise need no context, so they grade higher; RP only when its
     setup is self-contained in under ~10 s;
   - a moment that needs the stream's earlier context, or is talk with no visible payoff, is `weak`.
   Output `grades.json`. The tournament stays: it orders, the grade sets the bar.
2. **Design takes the strong ones** (pure `pickGraded` in `steps/design.ts`): ranked order, `strong`
   only, then `pickDistinct` as today, capped by `shortsPerVideo`, which becomes "at most N Shorts
   per video" (Settings label). No strong moment means no Shorts from that VOD.
3. **Length fits the kind:** design gets the kind as a target (chaos/reaction/clutch 12–30 s, RP
   30–45 s), replacing the flat 15–35 s for game streams.
4. Chat spikes, clips and audio events already reach discover and merge as tags (15b, 13h), so
   grading sees `[CHAT ×n]` / `[CLIPPED]` / `[EXPLOSION]` in the excerpt.

## Files to touch
- `shared/moments.ts`: `GradesSchema`. `shared/settings.ts`: only the comment and label for
  `shortsPerVideo` (the schema stays, so saved settings still parse).
- `core/pipeline.ts`: `gradeStep` between rank and design. `core/steps/design.ts`: read
  `grades.json`, `pickGraded`, kind in the prompt; version 2.
- `core/llm/prompts/design.md`: the length per kind (`llm-prompt` skill).
- `app/.../settings/FormSections.tsx`: "At most N Shorts per video".
- New: `core/steps/grade.ts`, `core/llm/prompts/grade-system.md` and `grade.md`,
  `fixtures/llm/grade-*.json`, `docs/research/2026-11-17-gaming-shorts.md`.

## Tests to write
- `pickGraded` keeps ranked order and takes only `strong` ones when some are graded lower.
- It returns nothing when no candidate is `strong`, and stops at the cap when many are.
- The grade step parses a recorded fixture and writes `grades.json`, and a candidate missing from
  Claude's answer counts as `weak`.
- Design gives the kind's length target in its prompt (fixture prompt snapshot).
- `pnpm eval` on the gaming entries: the Shorts you rated `good` still come out graded `strong`.

## Out of scope
- Learning the bar from our stats. The learner (S13) can read `grades.json` against
  viewed-vs-swiped once ~20 Shorts have stats.
- Grading non-gaming niches with a separate rubric: the GTA-only channel is the only one that matters
  now.
- Scraping YouTube for trending Shorts: no API gives retention, and views alone mislead.

## Open questions (yours)
- **Story spoilers.** On 2026-11-16 you allowed them. Rockstar is reported to take down videos showing
  the ending or cutscene compilations, and Take-Two sent DMCA takedowns in Aug 2026. Keep them
  allowed, or have grading mark cutscene/story moments `weak` for the first weeks?
- **Order.** Build this as 15e before the Nov 19 launch, ahead of the Twitch reader (15b)?

## New dependencies
None.
