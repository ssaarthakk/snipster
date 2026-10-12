# Changelog

One release per development phase. Details for each phase are in [docs/PROGRESS.md](docs/PROGRESS.md); plans are in [docs/plans](docs/plans).

## v1.1.0: Marketing samples via Drive
- **Post to YouTube switch:** a source with it off is clipped as usual, but its Shorts are never posted.
- **Google Drive:** connect it in Settings › Accounts. Shorts you approve from those sources upload to `Snipster/<source name>/` on your Drive, viewable by anyone with the link. Failed uploads are retried; after 5 tries you get an alert.
- **Links to send:** finished jobs on the Queue list their Drive links with a Copy button.

## v1.0.1: Fixes
- **Reschedule:** a cancelled post on the Posts screen can be scheduled again; it goes to the channel's next free slot.
- **Missed posts find a slot:** a post whose time passed now looks a week ahead for a free slot, instead of waiting when the next two days are full.
- **Cut-off downloads are caught:** a video section much shorter than asked fails the step, so Retry downloads it again. `pnpm snip inspect` shows a job's state.
- **No more stuck transcribe:** one daemon per PC, workers killed with their process tree, and "Quit completely" in the tray.

## v1.0.0: Windows app
- **An installer:** `Snipster Setup 1.0.0.exe`, a normal installer with a Start menu entry, a tray icon (the Snipster logo) and start at login. No repo, Node or terminal needed.
- **The background service** runs on the app's own built-in Node, bundled into one file. ffmpeg, ffprobe, uv and yt-dlp ship inside; yt-dlp keeps updating itself from the data folder.
- **First-run setup** builds the Python worker in the data folder with uv (and reuses its download cache), then checks the GPU. Jobs wait until it's done, and it runs again only when the worker changes.
- **Coming from the repo setup:** the installed app stops the dev daemon, backs up the database, and takes over start-at-login.
- **Settings › App** shows the version, the data folder and the third-party licenses.

## v0.11.1: Schedule and upload everything now
- A new setting under Settings › Posting. Every approved or cleared Short gets its slot up to two weeks out and uploads at once, private until its slot, so nothing waits on the PC.
- The Queue no longer shows an earlier attempt's failed step while a job runs again.

## v0.11.0: Redesign
- Every screen rebuilt: near-black with a lime accent, plus a light theme. A sidebar with Home, Review, Queue, Posts and Stats, then Sources and Settings.
- **Review:** a large player with a filmstrip, grid view, keyboard shortcuts (A, R, U, O, arrows, Space), Undo, "Approve all cleared", and previews of approved and rejected Shorts.
- **Home:** "Needs you", Queue / Next post / Stats tiles, and the autonomous mode card. Ctrl+V anywhere clips a pasted link.
- **Queue:** jobs shown in five phases with live progress. **Posts:** a week strip, posts by day, Retry now. **Stats:** a watched-per-Short chart by style version.
- **Settings:** one page with sections, a save bar, Accounts, System checks, Storage (free the space of posted Shorts and of folders no job uses) and the theme.
- An alerts drawer, toasts with Undo, and an error boundary with an `app.log`.

## v0.10.0: Hardening
- yt-dlp updates itself (stable, then nightly) and answers YouTube's bot check.
- A YouTube feed fallback; an expired Claude login waits like a usage limit.
- The eval's jobs are kept apart from the app's; links read their audio straight from the download.

## v0.9.0: Speed
- Audio first: moments are found from the transcript, and only the video around the designed Shorts is downloaded and aligned to the audio. About an hour for a long stream instead of four.

## v0.8.0: Learning loop
- First-week YouTube Analytics for each Short; winners and losers.
- Weekly style relearning for each channel, with rollback; the Stats screen.

## v0.7.0: YouTube posting and autonomy
- OAuth, scheduled private uploads with a publish time, and a quota ledger.
- Source discovery (RSS and Twitch), the nightly window, the tray, notifications, start at login, and the posting kill switch.

## v0.6.0: Desktop app
- The Electron app: Home, Queue (live progress and log), Clips, Sources (cam box drawn on a frame), Settings, and startup checks.

## v0.5.0: Review and the safety gate
- Contact-sheet visual review with a patch loop, and a strict post/hold judge as the gate; the hold queue.

## v0.4.0: Niche style profiles
- Per-niche style profiles measured from top clip channels; edit design and the discovery lens use them.

## v0.3.0: Finished Shorts
- The edit-list intent, compiler and validator; reframing, ASS captions, the ffmpeg render and the audio chain. The first postable clips.

## v0.2.0: Moment engine and eval
- Three discovery passes, merging, and a bias-controlled ranking tournament.
- The eval harness, matching against creators' official clips, with a rating page.

## v0.1.0: Media analysis
- Fetch, audio, transcription and diarization (WhisperX, pyannote), shots, faces, speaker map, audio events and signals, all cached per step.
- Also includes Phase 0: the scaffold (schemas, SQLite, the Claude wrapper, startup checks, the step runner, and the daemon API).
