# Cleanup leaks: freed jobs that fill up again, and yt-dlp leftovers (2026-10-28)

## Goal
The disk policy (product-plan §10, "Disk policy") must hold for good. On 2026-10-28 there were
16 GB in folders of jobs already marked freed, which the cleanup never looks at again:
- `ae385c65a2f6` (xQc): 13.4 GB. The eval downloaded `source.mp4` and the wavs again after the
  job was freed (before the eval had its own folder).
- `25fb126c0335`: 2.7 GB. `source-audio.m4a`, `audio.wav`, `video/` and yt-dlp's
  `download.mp4.part*` / `.ytdl` from an interrupted download.

These were deleted by hand. This plan stops them from coming back.

## Smallest design that works
1. **More leftovers in `freeSourceFiles`** (`core/jobs/free.ts`). It also deletes every file in the
   job folder whose name starts with `download.` (whole-video download: `.part`, `.part-FragN`,
   `.ytdl`) or `source-audio.` (the audio download and its partials). These are only partials
   once the job has ended: a running download resumes from them, and the folder guard below keeps
   a running job's files safe. A pure `isSourceFile(name)` holds the rule; the I/O stays as it is.
2. **Sweep freed jobs again** (`daemon/cleanup.ts`). Each hourly `freeAllReady` run also calls
   `freeSourceFiles` on finished jobs that are already freed. It does not call `setJobFreed` again.
   When nothing is left, it only checks a few file names, so it is cheap.
3. **Guard shared folders.** Jobs of the same link share one folder (two niches of one VOD).
   Sweep a freed job's folder only when *every* job of that folder is freed and none is active.
   Otherwise the sweep could delete a source that the other job still keeps for undecided Shorts
   or a heal. A pure `folderFreed(job, jobs, folder)` sits next to `folderInUse`.

## Files to touch
- `packages/core/src/jobs/free.ts`: `isSourceFile`, and list the folder's matching files.
- `packages/core/src/jobs/free.test.ts`
- `packages/daemon/src/cleanup.ts`: `folderFreed`, and the freed-job sweep in `freeAllReady`.
- `packages/daemon/src/cleanup.test.ts`
- `docs/PROGRESS.md` at the end.

## Tests to write
- `freeSourceFiles` deletes `download.mp4.part`, `download.mp4.part-Frag3` and `download.mp4.ytdl`,
  and counts their bytes.
- `freeSourceFiles` deletes `source-audio.m4a` and `source-audio.m4a.part`.
- It still keeps `shorts/`, `logs/`, `transcript.json` and the other small files (existing test).
- `folderFreed` is true when every job of the folder is freed. It is false when another job of the
  same link is not freed yet, or is still pending or running.
- `freeAllReady` deletes a `source.mp4` that came back into a freed job's folder, and leaves
  `freedAt` unchanged.
- `freeAllReady` leaves a freed job's folder alone while another job of that link is not freed.

Fixtures: temp job folders with small dummy files, like the existing tests. No video fixtures.

## Out of scope
- Automatic deletion of published Shorts' videos, or of the `logs/*.jsonl` Claude logs. Settings ›
  Storage and deleting by hand cover them.
- Failed jobs: they keep their files, because Retry resumes from them. Queue › "Free space" covers
  them.
- The eval's folder (`jobs/eval/`): a deliberate cache, deleted by hand.
- Settings › Storage awareness of shared folders: it already frees only published Shorts' videos.
  A hand-made list on 2026-10-28 deleted 8 Shorts that the other job of a shared folder had
  approved. They were already on Drive, so nothing was lost. The app's own paths need no change.

## New dependencies
None.
