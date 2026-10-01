# Plan: Phase 5 – visual review and final judge

## Goal
Before anything posts automatically, every rendered Short gets two checks (product-plan §6 S10, S11):
- **Visual review (S10):** Claude looks at frames of the finished Short and fixes the edit (by word index) or drops it.
- **Final judge (S11):** a separate, strict call scores the Short on a rubric. Code turns the scores into **post / hold / reject**.

The judge is calibrated against your ratings. The 16 rated Phase 4 Shorts are the first calibration set.

## Smallest design that works
New steps after `render`:

```
render → review → judge
         (≤ 2 rounds)
```

**Review images (`core/src/review/sheets.ts`):** pure ffmpeg arg builders, run with `cwd` = the job folder, written to `shorts/review/NN/`.
- **Contact sheet:** one frame every 1.5 s, 270 px wide, tiled 5 across, each stamped with its output time (drawtext with the bundled font).
- **Hook frame:** full size at 0.1 s.
- **Caption frames:** 4 full-size frames at the busiest caption lines, chosen from the render EDL's captions (a pure function).

**S10 review step (`steps/review.ts`):** one Claude call per Short, through `runLlm` with `imagesDir` (Read tool only, already in `claude-cli.ts`).
- **Input:** the image paths, the EDL intent, and the transcript window with word indices.
- **Checklist:**
  - a face cut off, or the wrong person or an empty panel in the cam area;
  - an awkward or empty frame;
  - a caption over a face, or unreadable;
  - layout flicker;
  - a weak first frame;
  - anything confusing without context.
- **Answer:** `pass`; `fix` with a revised `hook`, `segments`, `hookText` (word indices, validated by the existing `designSchema` refinements); or `drop` with a reason.
- **After a fix:** code recompiles and re-renders through the existing `compileIntent` and `renderShort`, then reviews once more. There are at most 2 rounds, and a Short still failing after round 2 is dropped.
- **Output:** `shorts/reviewed.json`, the Shorts list with `review: { rounds, issues }`.

**S11 judge step (`steps/judge.ts`):** a separate call with a different prompt and no design or review history.
- **Input:** the contact sheet, hook frame, transcript excerpt, EDL intent and title.
- **Output:** 6 scores (1–5) with one-line reasons: hook in the first 2 s, standalone clarity, payoff, visual quality, caption quality, title accuracy.
- **Verdict** (pure `verdictFor`, in `core/src/review/verdict.ts`):
  - **post** when every score is ≥ 4;
  - **hold** when the average is ≥ 3.5;
  - **reject** otherwise.
- At most **4 posts per video**. The extra posts become holds.
- **Output:** `shorts/judged.json`.

**Hold queue (data only):**
- `judged.json` is the queue for Phase 6's app and Phase 7's publisher.
- `pnpm snip run` prints the verdict and reasons per Short.
- The judge page shows the judge's verdict next to your rating, collapsed so it doesn't bias you. Unhide it after rating.

**Calibration (eval):**
- The report gains "Judge vs your ratings": agreement (Good ↔ post, OK ↔ hold, Bad ↔ reject), plus lists of the Good Shorts it rejected and the Bad Shorts it would post.
- The thresholds are code constants, tuned on these numbers. The rule for a threshold is that it never posts a Short you rated Bad.

**Reuse:**
- `runLlm` with `imagesDir`, `designSchema` for fix validation, `compileIntent` and `renderShort` for re-renders;
- `renderedShorts`, which is taught to prefer `judged.json` / `reviewed.json`;
- `ratingFor` for calibration, and `promptParams` / `LLM_SETTINGS` for caching.

## Files to touch
- **Existing:**
  - `core/src/pipeline.ts` (2 steps);
  - `steps/shorts.ts` (`renderedShorts` reads the latest list; `renderShort` is reused);
  - `shared/src/edl.ts` (`ShortsSchema` gains optional `review` and `judge` fields);
  - `core/src/eval/{evaluate,report}.ts` (the calibration table);
  - `daemon/src/{cli,judge-items}.ts` and `judge.html` (verdict display);
  - product-plan §6 S10/S11 "as built".
- **New:**
  - `shared/src/review.ts` (review and judge answer schemas);
  - `core/src/review/{sheets,verdict}.ts` + tests;
  - `core/src/steps/{review,judge}.ts` + tests;
  - `llm/prompts/{review-system,review,judge-system,judge}.md`.

## Tests to write
- **Sheets:** contact-sheet args use `fps=1/1.5`, `tile=5x…`, and a timestamp. Caption frames go to the 4 busiest lines. A short clip still gets 4 distinct times.
- **Verdict:**
  - posts when all scores are ≥ 4;
  - holds at an average of 3.5 with one score of 3;
  - rejects below that;
  - with 6 post-worthy Shorts, the 2 lowest become holds.
- **Review step (fake Claude, as in `design.test.ts`):**
  - a `pass` leaves the Short as it is;
  - a `fix` is validated, recompiled and reviewed again;
  - an invalid fix is repaired once;
  - a second failed round drops the Short;
  - `drop` keeps the reason.

  The re-render is replaced at the process boundary, not mocked.
- **Judge step:** its prompt never contains the design `why` or the review notes. The verdicts are written.
- **Calibration:** the report counts agreement and lists the disagreements.

No new media fixtures. The contact-sheet ffmpeg smoke test reuses the lavfi-generated clip from the render smoke test (marked heavy).

## Out of scope
- the hold-queue UI and "post held after N days" (Phase 6/7);
- posting;
- following a moved VTuber avatar;
- a cheaper review model (the model setting stays; switch it only if limits bite);
- SFX/music;
- judging raw moments.

## New dependencies
None. ffmpeg `tile`/`drawtext` and the bundled font already exist.

## Cost
About 6–12 review calls (with images) and 6 judge calls per video on top of Phase 4's ~20. That's about 32–38 calls a video, inside the product plan's budget (§7: ~25–35).

## Amendment (2026-10-01): calibrate the judge on audience data
- **Why:** the user pointed out that their ratings and Claude's are both guesses about what audiences like. Calibrating the judge on them only makes the two tastes agree. Real view counts are better ground truth.
- **Audience benchmark (`pnpm snip benchmark <niche>`):**
  - It uses the same clip channels as `styles/<niche>.json`.
  - From each channel's latest 100 Shorts it skips the 15 newest, because their views are still growing (listings carry no dates). It then takes the 4 most-viewed (hits) and the 4 least-viewed (flops). Comparing within one channel and period controls for channel size and timing.
  - Each one runs as a cached reference job (fetch, audio, transcribe, shots) plus a judge step: blind, with the same rubric and prompt, a contact sheet and 5 frames, the Short's own title and its words.
- **Measured:**
  - pairwise accuracy within each channel: the share of hit/flop pairs where the judge's average scores the hit higher;
  - the same for each rubric item;
  - the post / hold / reject rates for hits and for flops.

  50% is chance. The judge's prompt, item weighting and thresholds are tuned on this.
- **Kept:** the user's ratings stay as a second signal, for what views can't show (framing errors). The judge page keeps showing the verdict after rating (user's choice).
- **Limits:**
  - Views also depend on the thumbnail, timing, trends and the algorithm, which the judge can't see.
  - These are other clippers' edits.
  - Phase 8's own-channel retention data is the long-term ground truth.

## Result and decision (2026-10-01)
- **Streamers benchmark:** the rubric judge preferred the hit in only 57% of 128 within-channel hit/flop pairs (50% = chance).
  - By item: payoff 60%, title 54%, clarity 52%, visual 51%, hook 50%, captions 48%.
  - It rejected 16 of 32 real hits, often the absurd meme loops that the niche loves.
- **Decision (user):** the judge becomes a safety gate.
  - It lists concrete failures (framing, ending, captions, misleading title, context) and never scores taste.
  - No failures means post (ranking order, at most 4 per video). Any failure means hold.
  - The benchmark now measures the gate's false-alarm rate on real Shorts. The eval measures Bad Shorts posted and liked Shorts held.
