# 0014. Compilation jobs across VODs, cut from each Short's clean copy
Date: 2026-11-18
Status: accepted

## Context
"Ranking my top 5 GTA moments" Shorts and themed streamer montages reach far more views than single
clips (docs/plans/2026-11-17-phase-16-narration-formats.md, 16e). Until now a Short reads one job's
source only. The plan had each pick re-rendered from its job's source, but cleanup frees a source once
its Shorts are decided or posted, so most good clips would no longer be cuttable. The user chose
(2026-11-18) to keep a clean copy of every Short instead.

## Decision
- **Every Short render writes `shorts/NN.clean.mp4` in the same ffmpeg run**: the same cut and
  framing, with no captions, hook, narration or music (a `split`/`asplit` before the ASS and the
  mix). About 15–25 MB per Short. Freeing a published Short's video deletes its clean copy too.
- **A compilation is its own job**, link `comp:<YYYY-MM-DD>`, one a day. The daemon's hourly tick
  queues it once a channel has at least 5 candidates: Shorts of done jobs from the last 7 days whose
  source is allowed and posts, that cleared the safety check or that you approved, that still have a
  clean copy, and whose stream title matches the focus game. The job takes the top candidate's source,
  so the allowed check and posting work unchanged.
- **One Claude call picks** (`prompts/compile{,-system}.md`): a 5-clip ranking or a 4–6 clip
  montage, each clip a word range into that Short's own words (ADR-0004), with a slot label, a
  reaction caption and an optional narration line. The schema checks the ranges, 2.5–12 s per clip
  and 20–55 s in all. The candidates' words are their captions minus the narrator's.
- **Compose** cuts each range from its clean copy (0.1 s lead, 0.35 s tail, never into the next
  word), joins them at 1080×1920/30 fps into the job's own source and wav, and renders it with the
  normal Short renderer: one full-frame piece per clip, the narration (16a) and music (16b) steps
  reused, and the title band, ranking list, reaction box and streamer names as ASS overlays
  (`RenderEdl.overlays`).
- **The compilation Short is never judged**: it waits in Review and posts only once you approve it.

## Consequences
- Disk use grows by one clean copy per Short until it is published and freed.
- Shorts rendered before this change have no clean copy, so they are never candidates.
- The clips stay usable as single Shorts; a compilation only reads their files.
