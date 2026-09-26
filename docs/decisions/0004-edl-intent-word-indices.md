# 0004. Claude writes an EDL intent keyed by word indices; code compiles it and reframes

Date: 2026-09-26 · Status: accepted

## Context
In the original plan, Claude wrote the edit decision list with raw source timestamps. It also wrote output-clip times for shots, zooms and overlays, and picked a face track for every shot.
That breaks the rule "Claude returns indices, never timestamps", and it makes Claude do time arithmetic across trimmed segments and crop geometry from text summaries. Both are the main sources of invalid EDLs.

## Decision
- Claude writes an **EDL intent** (`shared/src/edl.ts`). Its segments, optional teaser, shot overrides, zooms, emphasis, hook overlay, SFX and thumbnail are all keyed by **global word indices**. Filler and pause cuts are proposed by code and approved or rejected by Claude.
- A pure compiler (`core/src/edl/compile.ts`) turns the intent into the **render EDL**:
  - it maps word indices to source times;
  - cuts fall in the gaps between words and are snapped to the 30 fps frame grid;
  - it maps positions to output time;
  - it builds crop boxes.
- `core/src/edl/reframe.ts` computes the default shot plan from shots, face tracks and the speaker map, following product-plan §9. Claude only overrides specific shots, and gives a reason.
- One optional **teaser** segment (≤ 4 s, taken from later in the clip) may play before the in-order body, as a cold open.

## Consequences
- Most validation rules hold by construction; the rest are checked before rendering. Review patches also use word indices.
- The compiler and reframer are pure functions with heavy unit tests. Claude calls get smaller and cheaper.
- Precise cuts depend on accurate word timings, so WhisperX alignment is required and not optional.
