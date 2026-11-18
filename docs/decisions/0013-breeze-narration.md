# 0013. A Breeze TTS narrator over each Short, through Snipster's own ComfyUI
Date: 2026-11-17
Status: accepted

## Context
YouTube's reused-content policy allows reused footage when viewers can tell there is a meaningful
difference, and it names a rewritten voiceover as one. The GTA channel posted raw streamer moments
with captions. The user decided (2026-11-17, docs/plans/2026-11-17-phase-16-narration-formats.md)
that every Short gets a narrator over the clip, with the stream ducked under it, in a designed
American voice. lasttake (same owner) already runs Breeze TTS 2 on this PC's 6 GB card through
ComfyUI portable (its ADR-0012).

## Decision
- **Claude writes the lines, code places them** (ADR-0004). Design returns 1–4 `narration` lines,
  each anchored to "start", "end" or a word index. A word line plays in the silence after its word
  and tightening keeps that silence for it; a start line gets a pre-roll of the footage before the
  first word; an end line gets a tail after the last word. The budget is 2.7 words per second of
  room (4 s for start and end), checked in the design schema, so Claude is asked again when a line
  is too long or its pause too short. A line that would overlap the one before waits for it; one
  that then runs past the end is dropped and logged. Under a line its words replace the captions.
- **Breeze runs in Snipster's own ComfyUI on port 8388** (lasttake owns 8288), started without
  `--lowvram` only for the narrate step and stopped after it, so WhisperX gets the card back. The
  worker's `speak` command ports lasttake's ComfyUI client and VoiceClone workflow, frees Breeze,
  hears each line back with WhisperX and speaks a garbled one again with the next seed (3 tries),
  then times each line's words by aligning its own text.
- **One channel voice.** Breeze has no preset speakers: Settings › Narrator designs 4 candidates
  with VoiceDesign from one instruction, the user picks one, and every line clones it. Clips are
  cached per voice and text, so a re-render never speaks a line again.
- **The mix.** The stream drops 12 dB under each line (60 ms down, 400 ms back) with a volume
  expression rather than the plan's `sidechaincompress`: the depth is then exact, whatever the
  narrator's level. The voice gets lasttake's de-esser and light compressor, and the loudness
  measure runs on the same mix.
- **A review fix keeps the line texts.** Its prompt says so; a rewritten line has no clip and is
  left out.

## Licence and disclosure
Breeze's code is Apache-2.0, but its weights and the audio they make are for research and
non-commercial use only; commercial use needs RESONIA, Inc.'s permission or their paid API. The
user chose "Breeze now, licence later": it is marked `ponytail:` in worker/breeze.py, and the licence
is bought or the engine swapped (Kokoro was named) before the channel earns. The voice is designed
from an instruction and imitates no real person, so YouTube's altered or synthetic content
disclosure is not needed for it.

## Consequences
- A narrated job spends ~30 min more on the GPU (~46 s of work per second of speech).
- Without Breeze installed or a picked voice, the step writes no narration and Shorts ship as
  before; the System checks list Breeze as optional.
- A job the night window starts while voices are being designed shares the card with it.
