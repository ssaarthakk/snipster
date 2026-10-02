# Queue progress, time left and live log (Phase 6 follow-up)

The user's first real job (3 h Twitch VOD, 11 GB) looked stuck: the Queue showed only step ticks,
no log, no progress, no time left, and the PC lagged with the disk at 100%.

## What changes
1. **Live log.** Every job log line (`jobs/<folder>/logs/job.log`) is also sent as a `log` event.
   The runtime logs each step's start, finish (with its duration) and failure.
   `GET /jobs/:id/log` returns the last 200 lines and the source duration (probe.json, or null).
2. **Step progress.** `WorkerContext.progress(fraction | null, detail)` is sent as a `progress`
   event (at most one per second per job), tagged with the running step:
   - yt-dlp prints machine-readable progress lines (`--progress-template`); a pure parser turns
     them into "x GB of y GB, about n min left";
   - the worker's `progress` lines with `pct` (transcribe, audio events) become fractions.
3. **Time left.** `STEP_COSTS` in shared (pipeline order; seconds per hour of source + fixed
   seconds, measured from the eval jobs' manifest times). A pure `timeLeftS` adds the steps not
   done; the running step uses its real fraction, else its elapsed time against its cost.
   A core test keeps `STEP_COSTS` names equal to `pipelineSteps` names.
4. **Queue card.** Overall bar + "about 1 h 10 min left · step 6 of 21", the running step with its
   own bar and detail, every step's tick, and a collapsible live log.
5. **Less disk and CPU load.**
   - A downloaded file that needs no re-encode is renamed to source.mp4 instead of copied (saves an
     11 GB copy); the remux of local files drops `+faststart` (a second full rewrite, not needed
     for local files).
   - The daemon runs at below-normal priority; ffmpeg, the worker and yt-dlp inherit it, so the PC
     stays responsive.

## Tests (first, red)
- shared: `timeLeftS` (done steps cost nothing; running uses fraction or elapsed; unknown duration
  → null), the event schema accepts log/progress events.
- core: yt-dlp progress line parsing; STEP_COSTS matches the pipeline; runWorker sends pct as
  progress; fetch renames a download.
- daemon: `GET /jobs/:id/log` (tail + duration; 404 for an unknown job).
- app: duration formatting.
