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

## Amendment (2026-09-28, Phase 3)
The Phase 2 eval showed that straight 40–60 s cuts don't work as Shorts (docs/research/2026-09-28-viral-clips.md). The intent is now shaped around a hook-first edit, and code decides more:
- **Fields:**
  - `hook`: an optional cold open of at most 3.5 s, played first;
  - `segments`: 1–5 in-order word ranges;
  - `hookText`: on-screen text for the first 3 s;
  - `emphasis`, `keepPauses`, `meta`, `thumbnailWord`, `why`.
- **Validated per moment:** the schema bounds indices to the words Claude was shown. Refinements check order, the hook length and a raw length of 15–60 s from real word times, so `runLlm`'s repair retry handles violations.
- **Code, not Claude, decides:**
  - pauses over 0.3 s become jump cuts; a marked `keepPauses` beat is capped at 0.6 s;
  - lone "um/uh" are dropped;
  - cuts snap to 30 fps.
- **Replaced by code:** `filler_cuts`, `shot_overrides`, `zooms` and `sfx` are gone for now. Instead, a punch-in (1.0 ↔ 1.1 scale) alternates at each cut within a shot, and pieces are split at least every 4 s, so something changes on screen every 2–4 s.
- **Reframe adds `stream`:** a small facecam that stays in the same corner in most shots gives content on top and the facecam below.
- **Render EDL:** it carries one seek per intent range (`inputs`), and pieces are trims inside them. That keeps ffmpeg to at most 6 decoders per render, even with dozens of jump cuts.

## Amendment (2026-10-27): the framing director names grid cells
Framing caused 34 of 57 real holds and 32 of 37 review drops. The causes were a wrong cam, a mis-aimed VTuber avatar, and boxless VTubers left in the blurred full frame. Detection can't tell which small face is the streamer, and it doesn't see anime avatars at all. Plan: docs/plans/2026-10-27-self-healing-framing.md.
- **What Claude does:** it looks at one source frame per scene under a labelled 16×9 grid (columns A–P, rows 1–9) and names **cell ranges**: the cam (the face or the avatar's head) and the action. It never gives pixels or crop sizes.
- **What code does:** `edl/reframe.ts` builds the cam panel, which holds all of the named cells at the panel's aspect, and the content crop, centred on the action. Ranges are validated with Zod (`rangeArea`).
- **When:**
  - before the first render, when no cam box is drawn and the Short would be at least half blurred full frame;
  - when a check flags the framing (review `reframe`, safety-check feedback).

  The answer is kept in `shorts/NN.framing.json` and reused by later renders of that Short.
- **Why cells and not coordinates:** a labelled choice is a discrete answer Claude reads off the image. Free coordinates drift, and they would put geometry back in Claude's hands, which this ADR keeps with code.

## Note (2026-11-12, 13j): action Shorts push in on beats
Action Shorts drop the alternating 1.0 ↔ 1.1 punch-in. Their game panel pushes in to 1.12× on beats instead, and code places these zooms, not Claude: `edl/beats.ts` picks the Short's game sounds, else its loudest sentences, at least 18 s apart. Talking Shorts keep the alternating punch-in.

## Amendment (2026-11-21, Phase 17b): silence is indexed as ticks
A gameplay moment where the streamer says nothing had no index, so Claude could not pick it, and the editor cut it as a pause. Plan: docs/plans/2026-11-19-phase-17-silent-moments.md.
- **Ticks:** every stretch of 3 s or more without speech (before the first word, between sentences, after the last, or a whole file without speech) becomes silent sentences of at most 10 s (`analysis/silence.ts`). Each is a run of about 1 s **ticks**: words with empty text and speaker, `silent: true`. Words and sentences stay one numbered sequence, so every step refers to silence the way it refers to speech, and Claude still writes only indices.
- **The rule Claude reads:** ticks at the start or end of a segment play; ticks between spoken words inside a segment are a pause and are cut like any pause. A Short that never starts or ends on a tick compiles as before (17a made the editor tolerate ticks).
- **Tags:** a silent sentence is its own numbered `no speech` line, tagged with the sounds that start in it, chat when nobody spoke in the spike's span, and `[LOUD]` by its peak against the silence around it.
- **Cost:** a transcript re-run renumbers every index, so every later step runs again; finished jobs keep their old transcript. Edits and fixes are refused while a job runs again.
- **The look (17d):** between merge and rank, Claude sees the best 8 mostly silent moments (at least half their seconds without speech) as 3×3 contact sheets of numbered tiles, one frame every 2 s (at most 18), each stamped with its number and source clock (`look/sheet.ts`, `steps/look.ts`). It answers with a tile number, never a time; code maps the tile to the word or tick playing then, the same way grid cells stand for pixels. What it saw becomes a `[SEEN …]` tag on the transcript (`looks.json`), so rank, grade, design and review read it as text. Only a job with the whole video looks (a local file, a live cut); a link's job writes an empty `looks.json` until 17e.
