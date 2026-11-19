# 0015. A live cut runs first and always yields a Short, held when a check fails
Date: 2026-11-19
Status: accepted (amends 0011 for live cuts; reverses 15d's idle rule)

## Context
On the GTA 6 launch night the live path (15c/15d) logged ~200 chat spikes, cut 11 and made 0 Shorts.
Live jobs waited for an idle PC and behind a VOD job; four gates (merge checks, the quality bar,
design skip, review drop) deleted every moment of a two-minute cut; a recorder that lost its audio
kept feeding broken cuts; and a 9-cut cap counted the failures. The user decided (2026-11-19): live
Shorts must come out, and a doubtful one goes to Review instead of being dropped.

## Decision
- **A live cut's best moment is always designed and rendered.** A check it fails (needs context,
  length, unclear words, a grade below strong, the editor's drop) is carried as `flags` and the judge
  appends them as `moment` failures: the Short is `held`, shown in Review with its reasons, and posts
  only after approval. VOD jobs keep the quality bar (0011); only "unclear words" became a flag there.
- **Live jobs run first, always**: no idle gate, and a running job of another kind steps aside and
  resumes from its manifests. Retry keeps a live job live.
- **Nothing broken is queued**: each minute the newest finished segment is probed and a stalled or
  audio-less recorder restarted; a cut is probed (video, audio with channels, ≥ 60 % of its span).
- **Strongest spike first**: moments wait while their recording lasts; one live job per channel in
  the queue; 20 cuts per channel per day, failed jobs not counted. A moment never cut is logged.

## Consequences
- Most live Shorts are held, not auto-posted, until the "unclear" cutoff (0.6 on the alignment score)
  is calibrated for game audio.
- A VOD job is slower while a stream is live (the step it was in is redone after each live job).
- The GPU is used while the PC is in use. Pause live clips, or Stop one stream, from the Queue.
