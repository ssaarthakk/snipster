# Cancel a job, and transcribe that survives a restart (2026-10-18)

## Why
A 5.6 h Twitch VOD sat in transcribe for 8 hours and held up the whole queue. Twice the daemon
stopped (killed from outside, nothing in its log) and transcribe started again from 0%, losing
50% and 75%. There was no way to stop the job from the app.

## What
1. **Cancel** (Queue card, any job that's queued, running or waiting for the usage limit).
   `POST /jobs/:id/cancel`. A running job's processes are killed through an AbortSignal that the
   runner gives each job's step runner (`RunOptions.signal`, `runSteps(…, signal)`). The job ends
   `failed` with a `cancel` pseudo-step ("You cancelled this job."), so it is never requeued
   after a restart and Retry brings it back (Retry clears the pseudo-step). No failure alert for a
   cancel. A job cancelled while waiting for the usage limit stays cancelled when its 30-minute
   retry fires.
2. **Transcribe resumes.** The worker already transcribes in 30-minute chunks; each chunk's words
   are now saved in `asr-parts/` (named after the WAV's size and mtime, so a new audio.wav never
   reuses old parts) and skipped on the next run. The folder is deleted once asr.json is written.
3. **Time limit.** Transcribe gets 12 h instead of 3 h: a 5.6 h stream needs about 2.5–4 h, and
   with resume a timeout no longer loses the work done.

## Not doing
- A separate `cancelled` status (failed + Retry already covers it).
- Finding what killed the daemon: no trace was left; resume makes it cost minutes, not hours.
