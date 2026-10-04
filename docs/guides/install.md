# Installing Snipster on Windows

Snipster ships as a normal Windows installer. You don't need the repo, Node, pnpm or a terminal.

## Before you install
- **Windows 11 and an NVIDIA GPU.** Transcription and face tracking need CUDA; a current GeForce driver is enough.
- **Claude Code**, installed and logged in: open a terminal and run `claude` once. Snipster uses your own Claude subscription through it.
- **About 15 GB of free space** for the AI models, plus room for the streams being clipped.

## Install
1. Download `Snipster Setup <version>.exe` from the latest [release](https://github.com/ssaarthakk/snipster/releases).
2. Run it. The installer isn't code-signed yet, so Windows shows "Windows protected your PC": click **More info → Run anyway**.
3. Choose **Only for me** (no admin prompt) or **Anyone who uses this computer**.
4. Snipster starts. The first time, it shows **Setting up Snipster** while it downloads Python and the AI models (PyTorch with CUDA, WhisperX, pyannote; several GB). This happens once, and your jobs wait until it's done. If it stops (no connection, no space), fix that and click **Try again**: it carries on where it stopped.
5. Open **Settings → Accounts** to connect your YouTube channels (see [youtube-setup.md](youtube-setup.md)), and **Sources** to add the creators you're allowed to clip.

## Where things are
- **The app:** `%LOCALAPPDATA%\Programs\Snipster` (only for me) or `C:\Program Files\Snipster` (everyone).
- **Your data:** `%LOCALAPPDATA%\Snipster`. This holds the database, jobs and Shorts, the AI models, settings and logs (`daemon.log`, `app.log`). **Settings → App → Data folder → Open** takes you there.
- **In the background:** Snipster keeps running in the tray when you close the window. With **Start at login** on, its background service starts when you sign in to Windows, so posting and overnight clipping carry on.

## Updating
Run the new installer over the old one. Your data stays. If a new version changes the AI worker, the setup screen appears once more, and it reuses everything it can.

## Uninstalling
Use **Settings → Apps → Snipster → Uninstall**. Your data folder is kept. Delete `%LOCALAPPDATA%\Snipster` yourself if you want everything gone.

## Coming from the development setup
The first start of the installed app takes over from a repo setup on the same PC:
- it stops the dev daemon;
- it backs up the database to `snipster.db.bak-<date>`;
- it points start-at-login at the installed app.

Don't run `pnpm dev` while the installed app is running: two background services would both post.

## Building the installer yourself
```bash
pnpm build:win    # collects ffmpeg, uv and yt-dlp, builds the app, then the installer
```
The installer lands in `packages/app/dist-installer/`. It bundles the ffmpeg build on your PATH, uv from mise and the repo's `yt-dlp.exe`: see `scripts/collect-bin.ts`.
