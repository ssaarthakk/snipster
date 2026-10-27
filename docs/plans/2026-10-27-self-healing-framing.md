# Plan: self-healing framing (steady layouts, vision framing director, heal loop, learned cam boxes)

## Context
Held and dropped Shorts are mostly framing. A read-only count over the 68 `judged.json` files in `%LOCALAPPDATA%\Snipster\jobs` found:
- 57 holds with real failures: 34 for framing, 11 captions, 11 title, 4 ending, 2 context;
- 37 review drops, 32 of them for framing.

Grouped by cause:

| Cause | ≈ Shorts | Why it happens |
|---|---|---|
| Layout flicker (stream ↔ blurred full frame ↔ split) | 15 | `frameFor` decides each ≤4 s piece on its own; one missed camfind sample flips the layout. The product plan's "stable camera" rule (§9) was never built. |
| Wrong cam or person (broadcast cams, HUD portrait, browser sidebar, the listener) | 12 | Heuristics can't tell which small face is the streamer. Needs eyes. |
| VTuber avatar mis-aimed or cut off; boxless VTubers get the whole frame over blur | 8 | The avatar crop is centred on the drawn box, not the avatar. Anime faces aren't detected. 19 new sources have no box. |
| Cam off-centre (the user's report) | several | `streamFraming` (`reframe.ts:136-143`) centres the cam crop on the **box**. A saved box wider than 1080×768 leaves the face to one side. Each piece also takes its own median, so the cam jitters. |
| Gameplay crop in the wrong place (empty browser page, dark panel) | 4 | The content crop always sits at the frame's centre (`contentCenterX`). |
| Black screen with the share down | 3 | Not fixable; a drop is correct. |

Two things are also missing:
- **No repair path.** The review's `fix` changes word indices only, so framing can only be dropped. Judge failures feed nothing back. Held Shorts have no "fix" action, even though `cleanup.ts` keeps the source video "so a held Short can still be fixed".
- **No research data on layouts.** Web research found no measured retention data comparing layouts. The consistent practice in clipping tools (Eklipse, Wayin, OpusClip) is to stack the facecam or avatar panel with a gameplay crop aimed at the action, and to avoid blurred full-frame fits ("empty space → swipe"). So: **never use blurred full-frame for a stream that has a cam or avatar**, and aim the gameplay crop at the action.

**Two more asks (2026-10-27):**
- Shorts that pass the safety check are auto-approved, and Review shows only held Shorts. Cap holds also post automatically, after the others.
- Track how held Shorts the user approved perform against auto-posted ones.

**Outcome:** fewer framing failures at the source; Shorts that still fail are repaired automatically; held Shorts can be repaired with one click; each source's cam box is learned so the next job starts right.

User decisions (2026-10-27):
- The director runs **on flags plus for boxless Shorts**.
- **A Fix & recheck button** for existing holds.
- A learned box **fills the source's box only when it's empty**, never overwriting a drawn one.

## Approach

### A. Steady framing (pure code, no Claude), render version 18
1. **Cam centred on the face** (`edl/cam.ts`, `edl/reframe.ts`):
   - `camFor` returns the face centre as well as the box.
   - `streamFraming` centres the cam crop on the face's x and y (face at `CAM_FACE_Y`), clamped inside the saved box when one is used.
   - The saved box only bounds the crop; it no longer sets its centre.
2. **One cam position for each cam place across the Short:**
   - `steadyFace` already ranks places across all samples. Use the median over `facesAt(all, place)` (the whole Short) instead of over the piece's samples.
   - Pieces with the same cam get identical crops, so there's no jitter.
3. **Steady layouts.** A new pure pass `steadyPieces(pieces)` in `edl/steady.ts`, called at the end of `buildPieces` (`compile.ts:89`):
   - If the Short has a cam or avatar in some pieces, a `fallback` piece takes the `stream` framing of its nearest stream piece. A cam that is there but missed is far more likely than one that is really gone for 2 s.
   - Any layout run shorter than `MIN_RUN_S = 3` takes the framing (crops, captionY, hookY) of its longer neighbour.
   - Real scene changes that last ≥ 3 s still switch, as with xQc 04's full-screen cam.
   - The punch-in zoom pairing is recomputed after the pass.
4. **Tests first:** `steady.test.ts` and additions to `reframe.test.ts`:
   - a missed-cam fallback piece becomes stream;
   - a 1.5 s split between stream runs is absorbed;
   - a 5 s single run stays;
   - a saved box twice as wide as the panel gives a crop centred on the face.

### B. Framing director (vision)
Claude looks at **source** frames overlaid with a labelled spreadsheet grid: columns A–P and rows 1–9 (16×9 cells, 120 px at 1080p). The frame also shows the current crops (red = cam panel, blue = gameplay).
- **Claude answers with cell ranges, not pixels.** Code turns them into geometry. This keeps ADR-0004's spirit ("Claude picks a labelled option, code builds geometry"); an amendment to the ADR records it.
- **Schema** (`shared/src/framing.ts`): `{ scenes: [{ scene: int, cam: "C6:D8" | null, action: "F2:L7" | null, note }] }`, validated with a cell-range regex and bounds.
  - `cam` is the streamer's face or the avatar's head and shoulders.
  - `null` means no cam is visible, so the stream layout is not used there.
- **Scenes:** the Short's pieces grouped by shot, capped at 6. Each scene gets one frame from its midpoint, taken with `frameArgs` (`review/sheets.ts:29`) and `locate` (`media/sections.ts`).
- **Pure helpers** (`core/src/framing/grid.ts`):
  - ffmpeg args for the grid overlay (`drawbox` / `drawtext`, the bundled font);
  - `rangeToBox`;
  - `camPanelFor(range)`: a 1080:768 crop centred on the range, sized to fit it;
  - `contentFor(range)`: a 1080:1152 crop centred on the action, using `fitCrop`.
- **Result file:** `shorts/NN.framing.json`, holding scene source spans plus boxes in source pixels.
  - The `Frame` gains `overrides`. `frameFor` uses an override when a piece falls inside a scene; otherwise it uses the defaults from A.
  - The file is cached against the spans, like `NN.cams.json`.
- **Call:** `core/src/framing/director.ts` uses `runLlm` with `imagesDir`. Prompts are `framing-system.md` and `framing.md`. The prompt includes any feedback text (the review's or judge's issue details).
- **When it runs:**
  - In `shortRenderer` (`steps/shorts.ts:166`), after camfind, when the source has no saved box **and** camfind found no cam in the Short. These are the boxless VTubers and odd scenes that would get blurred full-frame or game faces.
  - On flags; see C.

### C. Heal loop (feed checker feedback back to the editor)
1. **Review (S10)** gets a new verdict, `reframe`, for a framing problem:
   - Code runs the director with the review's issues as feedback, re-renders through `shortRenderer`, and reviews again.
   - `drop` stays only for problems no reframe or word change can fix, such as a black screen.
   - `MAX_ROUNDS` goes from 2 to 3. Review step version 2.
   - `review-system.md` gets the new verdict. The prompt change is checked with `pnpm eval`.
2. **Judge (S11) feedback:** when the judge holds a Short with real failures (not a cap hold), it heals once:
   - It runs the reviewer for that Short with `feedback` = the judge's failure details. A new `{feedback}` block in `review.md` says "A final check found: …".
   - The editor answers `fix` (words, title, ending), `reframe`, or `pass`. A `drop` here keeps the Short **held**; a heal never deletes it.
   - The Short is then judged again. If it still fails, it stays held, with both judgements' issues kept.
   - `capPosts` runs after healing. Judge step version 2.
   - The reviewer's per-Short function is exported from `steps/review.ts` so the judge reuses it.
3. **Not healed:** the single-letter caption bug (`4e94cd…`, `ccbbae…`, 5 drops). That's a transcript or alignment bug, fixed separately; see Out of scope.

### D. "Fix & recheck" for held Shorts
- **API:** `POST /clips/:jobId/:nn/heal` (`daemon/src/api-jobs.ts`).
  - Refused when the source video is freed or when the Short was decided.
  - Runs C.2's heal for one Short in the background, with a per-clip lock.
  - Rewrites that entry in `judged.json` and re-applies `capPosts`.
  - The poster picks the Short up through the normal `verdict === 'post'` rule.
- **UI:** in Review, a held Short shows **Fix & recheck**, then "Fixing…" while it runs, then the new verdict and reasons. Errors such as a Claude usage limit show as a toast.

### E. Learn the source's cam box (self-improving)
- **Trigger:** a job finishes in `daemon/src/job-runtime.ts`, the source has `cam === null`, and a Short whose framing came from the director was posted (verdict `post`).
- **What it saves:** the cam box that Short used most, normalized. `avatar` is set to true when camfind found no real face in it.
- **After saving:** it raises an info alert ("Learned the cam box for X; check it in Sources"). Later jobs start with the box, so the director stops running for that source.
- **Never** overwrites a box the user drew.

### G. Only held Shorts need you (done first; small, independent)
Today "To review" means no decision and no post row (`needsReview`, `app/.../lib/needs-you.ts:15`). So a cleared Short waiting for a free slot shows up there too. So do the 47 "cap holds", which passed the check but are over the 4-per-video cap: `capPosts` turns them into `hold` with an empty `failures` list.

- **The gate in one place.** A pure `gateOf(judge)` in `shared/src/judge.ts` returns:
  - `cleared`: post;
  - `extra`: hold with no failures, meaning over the cap;
  - `held`: hold with failures;
  - `none`: not judged.

  It works on the `judged.json` files already on disk, so no migration is needed. `Clip` gains `gate`, set in `daemon/src/api-jobs.ts` (`listClips`).
- **Auto-approve (user's choice):** `cleared` and `extra` are postable without a decision (`postable`, `core/posting/plan.ts:71-76`).
  - `planPosts` sorts the `extra` Shorts after every other Short, so a video's 5th and later Shorts go out only when nothing else waits.
  - `capPosts` stays as it is; `extra` is just read from it.
- **Review:** `needsReview` becomes no decision, no post, and gate `held` or `none`.
  - Cleared and extra Shorts waiting for a slot appear under Approved as "Waiting for a slot".
  - "Approve all cleared" (`ReviewBody.tsx:95`) is deleted, since nothing cleared is left to approve.
  - The Home "Needs you" count follows automatically.
- **Cleanup:** `readyToFree` (`daemon/src/cleanup.ts`) counts `cleared` and `extra` Shorts as decided, so a source is freed once its held Shorts are decided, not after 7 days.
- **Tests:**
  - `gateOf`;
  - `postable` and `planPosts` with an extra Short ordered last;
  - `inTab` / `needsReview`;
  - `readyToFree`.

### H. Did I make the right call? (performance by gate)
- **Data:** `StatsRow` (`shared/src/stats.ts:45`) gains `gate` and `heldFor` (failure kinds).
  - `statsRows` (`daemon/src/learn-data.ts:44`) reads each post's `judged.json` entry through `latestShorts`, cached per job. `judged.json` survives cleanup, which frees only the video and audio.
  - A healed Short (D) carries `healed: true` on its entry, so it shows as its own group. That measures the heal loop too.
- **Groups:**
  - Cleared (auto-posted)
  - Over the cap (auto-posted later)
  - Held, you approved (also split by failure kind: framing, captions, title, …)
  - Healed
- **Stats screen, new card "Safety check vs your call":** for each group, the Shorts with final stats, average view %, and average views. The table also gets a Gate column and filter.
- **Limits:**
  - A group with fewer than 10 Shorts with final stats shows "too few yet", like the rollback rule.
  - Shorts you rejected never post, so the card can't say whether a reject was wrong.
- **Tests:** a pure `gateSummaries(rows)` next to `versionSummaries`, with tests.

### Optional (user's gameplay ask; costs more quota)
- **F. Director on every avatar-source Short,** to aim the gameplay crop at the action in each scene, not only on flags. Adds about 6–8 image calls to each VTuber job.
- Recommend turning it on after A–E show results, so the gain can be measured.

## Order of work
**G → H → A → B → C → D → E.**
- G and H are small and change the user's daily flow at once. H also has to start collecting before the heal work, so there's a baseline.
- A is pure code and fixes the biggest cause, flicker.
- B to E build on each other.

Each part ends with `pnpm check` and a PROGRESS.md entry. Commit only when the user asks.

## Files
- **Changed** for G and H:
  - `shared/src/{judge,stats,api}.ts`
  - `core/src/posting/plan.ts`
  - `daemon/src/{api-jobs,learn-data,cleanup}.ts`
  - `app/.../lib/{needs-you,review}.ts`
  - `app/.../screens/review/ReviewBody.tsx`
  - `app/.../screens/stats/*`
- **Changed** for A to E:
  - `core/src/edl/{cam,reframe,compile}.ts`
  - `core/src/steps/{shorts,review,judge}.ts`
  - `core/src/llm/prompts/{review-system,review}.md`
  - `shared/src/{review,edl}.ts` (the `reframe` verdict; `framing` source on `ShortEntry`)
  - `daemon/src/{api-jobs,job-runtime}.ts`
  - `app/.../screens/review/ReviewBody.tsx`
  - `docs/decisions/0004-*.md` (amendment)
  - `docs/PROGRESS.md`
- **New:**
  - `core/src/edl/steady.ts` (+ test)
  - `core/src/framing/{grid,director}.ts` (+ tests)
  - `shared/src/framing.ts`
  - `llm/prompts/framing-system.md`, `framing.md`
  - `docs/plans/2026-10-27-self-healing-framing.md` (this plan, via /plan-feature)
- **Reuse:**
  - `fitCrop`, `even` (`reframe.ts`)
  - `frameArgs` (`review/sheets.ts`) and `locate` (`media/sections.ts`)
  - `shortRenderer` / `renderShort` / `finalIntent`
  - `runLlm` + `imagesDir`
  - `judgementOf` / `capPosts` (`review/verdict.ts`)
  - fake Claude, as in `design.test.ts` / `review.test.ts`
- No new dependencies.

## Verification
0. **G and H:**
   - In `pnpm dev`, To review lists only Shorts with failures or not judged. The ~47 cap holds and any cleared-but-unscheduled Shorts move to Approved as "Waiting for a slot".
   - The Posts screen shows the poster scheduling them, extras after the others.
   - Stats shows the gate card, with counts that match the read-only count over `judged.json`.
1. **Tests:**
   - `pnpm test -- steady reframe grid director review judge`. The review and judge tests use fake Claude: a `reframe` round writes `NN.framing.json` and re-renders; a judge hold heals once and is re-judged; a heal `drop` stays held.
   - Then `pnpm check`.
2. **Flicker metric before and after A:** a read-only script counts layout switches per Short and the share of `fallback` pieces in Shorts that have a stream piece, across `jobs/*/shorts/NN.edl.json`. Then `pnpm snip run <url> --force render` on 3 held jobs (CaseOh `40ecc5…`, Nick `8cd9a2…`, Shylily `2ffeab…`) and compare. Inspect `NN.jpg` and the contact sheets for a centred cam.
3. **Director:** run it on a boxless VTuber job, such as Calli `173f9f…` or Dima `beeb4e…`. Check that the grid image and `NN.framing.json` look right, and that the avatar panel is centred.
4. **Heal on real holds:** press Fix & recheck on the 34 framing holds via the app (`pnpm dev`). Count how many come back `post`. That number is the result to report in PROGRESS.md.
5. **Learning:** after a boxless VTuber job posts, its source shows the learned box in the Sources drawer, and the next job skips the director.
6. `pnpm eval` for the changed review prompt; note the safety-gate numbers.

## Out of scope
- **The single-letter caption bug** (5 drops, Japanese or character-level alignment). It needs its own fix, done next.
- **Feeding title and caption holds into the design prompt as lessons.** Too few cases yet (11 each). The heal loop already lets the editor fix titles.
- **Tracking moving avatars or the crosshair within a scene.** Per-scene choice first.
- **A "Layout vs retention" view in Stats.** Add it once F runs and there's enough data.
