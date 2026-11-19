# Live clips hardening (after the GTA 6 launch night)

## Goal
Every live cut ends as a Short (posted, or held in Review with its reasons), the recorder cannot
break silently, and no moment is dropped without a logged reason (product-plan §6 S5–S11, Phase 15).
On 2026-11-18/19 the app logged ~200 chat spikes, cut 11 clips and made 0 Shorts.

What went wrong (verified in code, the job folders, the DB and `daemon.log`):
- YouTube's audio input died; ffmpeg kept writing video-only segments and stayed "alive". Five cuts
  had no audio and failed at fetch (`-map 0:a:0`). Nothing checks a cut before it is queued.
- The cap (9 cuts a day, all channels, failed jobs counted) was used up at 02:54. Moments were
  dropped first come first served with no log: 190 of 201 were lost.
- Live jobs waited for 5 idle minutes and behind a VOD job (2 h, then 54 min).
- Four gates delete moments (merge checks, grade, design skip, review drop). 21 of 24 live moments
  failed "unclear words", which is the alignment score: 0.50–0.62 on game audio against a 0.6 cutoff.
- Retry made a live job manual; one thrown error aborted the live tick for every stream; cuts and
  the YouTube chat file were never deleted; there was no pause.

User decisions (2026-11-19): live always yields a Short and failed checks hold it; VOD keeps the
quality bar but "unclear" holds instead of dropping; 20 cuts per channel per day, strongest spike
first, failed jobs not counted; live jobs run first, always, pausing a running VOD job; a Pause for
live clips and a Stop per recorded stream.

## Smallest design that works
1. **One Short per live cut.** `PipelineOptions.live` (from the job's `live_moments` row). Merge
   keeps failed checks as `flags` on the candidate (live: nothing dropped; VOD: only `unclear` is a
   flag). Pure `pickGraded`: the strong ones, else for live the best-ranked moment, flagged. A live
   design may not `skip`; a live review never drops. The judge appends the flags as `moment`
   failures, so the existing `held` gate, Review tab and approve-then-post work unchanged.
2. **Live first.** The idle gate is deleted. `runNext` steps a running non-live job aside
   (`STEP_ASIDE`, as Start now does) when a live job waits. `retryNow` keeps `origin = 'live'` and
   clears the step states.
3. **No broken clip.** `parseProbe` needs an audio stream with channels. Each tick probes the newest
   finished segment and restarts a stalled or audio-less recorder. A cut is probed before it is queued.
4. **Best first, 20 per channel.** Pure `triage(pending, now)`: expired moments are logged, the
   strongest ready one is cut when the channel has no live job in the queue and is under its cap.
5. **Pause and Stop.** A Queue button flips `live.enabled` and stops the watches at once; a Stop per
   stream keeps an in-memory set of stopped sources until the stream ends.
6. **Live context.** The spike becomes `chat.json`; two prompt files are appended for live jobs only;
   with no candidate, the sentences around the spike become one.
7. **Resilience and disk.** A dead chat reader restarts alone; bad chat lines are skipped;
   timestamps in `daemon.log`; an hourly sweep deletes finished cuts.

## Files to touch
- shared: `moments.ts`, `edl.ts`, `judge.ts`, `api.ts`, `settings.ts`.
- core: `moments/merge.ts`, `steps/{discover,design,review,judge,shorts,fetch,chat}.ts`,
  `pipeline.ts`, `db/{jobs,live-moments,open}.ts`, `discovery/youtube-chat.ts`.
- daemon: `live.ts`, `live-record.ts`, `runner.ts`, `job-runtime.ts`, `no-shorts.ts`, `api.ts`,
  `main.ts`, `cleanup.ts`, `loops.ts`; `idle.ts` is deleted.
- app: `LiveNow.tsx`, `Queue.tsx`, `verdict.tsx`, `gates.ts`, the Live clips settings row.
- New: `core/moments/live-cut.ts`, `daemon/live-cut.ts`, prompts `live-cut.md`, `live-design.md`.

## Tests to write
- merge: does keep an unclear moment flagged behind the clean ones (VOD); does drop nothing for a
  live cut.
- design: does give a live cut its best-ranked moment when none is strong; does refuse a skip.
- review: does keep a live Short the editor would drop, flagged. judge: does hold a clean Short
  that carries flags, and does not heal for flags alone.
- fetch: does refuse a source without an audio track. live-record: `pickSegments`, `stalled`,
  `recordArgs`, a cut without audio is a fault. live-cut: `triage`.
- db: the cap counts per channel and skips failed jobs; retry keeps `live`; live before manual.
- runner: does pause a running job for a live job and resume it; does not leave a job running.
- `noShortsReason` with grades; a chat line that is not JSON counts nothing; stale cut folders.

## Out of scope
- Calibrating the "unclear" cutoff (needs data). Until then most live Shorts are held, not posted.
- ffmpeg `-xerror` (unverified on Twitch ad breaks). Shorter worker timeouts. Cutting from the VOD.
- Moments with no speech at all: an empty transcript still fails the job.

## New dependencies
None.
