# 0010. Claude names the region, code tracks motion inside it
Date: 2026-11-12
Status: accepted

## Context
The game-first panel of an action Short shows only ~45% of the frame's width. The framing director
(ADR-0004 amendment) gives one still action x per scene, at most 6 per Short, from single frames.
Game action moves within a scene. Asking Claude per frame would be slow and costly, and it would
also break ADR-0004: Claude would be choosing crop geometry over time.

## Decision
The director's action x (else the panel's centre) stays the base. Code decodes each stream piece
to 320 px grey frames at 10 fps. The crop-wide window of columns with the most frame-diff motion is
the target: it ignores a still HUD, and the cam box is masked. The crop leaves its base only for
≥10% more motion. A tripod camera turns the targets into pan keys (deadzone, capped speed, jump
confirm, snap at shot cuts). Ported from openshorts (MIT).

## Consequences
- Only action Shorts pan; talking Shorts keep one still crop per piece.
- One small ffmpeg decode per stream piece, cached in `shorts/NN.motion.json`. No Claude calls.
- A camera pan moves every column alike, so the crop stays still then (a known limit).
