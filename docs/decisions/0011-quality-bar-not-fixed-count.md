# 0011. A quality bar decides how many Shorts a video gives, not a fixed count
Date: 2026-11-17
Status: accepted

## Context
The rank tournament only orders a video's moments against each other, and design took the top
`shortsPerVideo` (6). A dull stream still gave 6 Shorts, and weak uploads spend posting slots. The
user asked for Shorts researched to perform, not a fixed number (docs/research/2026-11-17-gaming-shorts.md).

## Decision
A `grade` step after rank makes one Claude call that grades every merged moment on its own:
strong, maybe or weak, plus its kind (chaos, reaction, rp, clutch, talk). Design takes only the
ranked moments graded strong. `shortsPerVideo` becomes a cap, and the kind sets the length design aims
for. The tournament stays, to order the strong ones. Grade uses the rank model, with no setting of its own.

The prompt grades the best Short an editor could cut from a moment, not the raw stretch. The first
version graded the raw stretch, and only 2 of your 15 matched "good" CaseOh Shorts came out strong.
After the change it was 13 of 15, and a dull FNaF stream still got 0 of 4.

## Consequences
- A video can give no Shorts. Nothing falls back to "maybe" moments.
- One extra Claude call per video (~1 min).
- The rubric comes from vendor blogs, so it's tuned on two streams only. The learner (S13) should
  compare grades with viewed-vs-swiped once ~20 graded Shorts have stats.
