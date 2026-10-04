# Phase 12: standalone Windows app

## Goal
Install Snipster like any Windows app (a `Snipster Setup.exe`), without the repo, pnpm, mise or a terminal, and keep every bit of today's data. For the user's own PC first. Selling (payments, licensing, auto-update, signing) is a separate, later decision (product-plan §12, Phase 12 row).

## What the user gets
- **An installer:** per-user (no admin prompt), into `%LOCALAPPDATA%\Programs\Snipster`, with a Start menu entry, an uninstaller and "Start Snipster when Windows starts" (the existing setting).
- **The same data:** everything stays in `%LOCALAPPDATA%\Snipster` (database, YouTube connections, Twitch app, Shorts, learned styles, settings). The installer never touches it, and uninstalling keeps it.
- **One click to run:** the app starts the daemon itself (no Node install), in the tray as today, and X still hides to the tray.
- **First run sets up the worker:** a "Setting up Snipster" screen downloads Python and the ML packages into the data folder (several GB, the GPU build of PyTorch), with progress, resumable, and only once.
- **Tools included:** ffmpeg/ffprobe ship inside; yt-dlp is copied to the data folder so it keeps updating itself from GitHub; uv ships inside (it builds the worker).
- **Still separate:** Claude Code (`claude`, installed and logged in by the user) and an NVIDIA driver. The startup checks say what is missing.

## How it works (smallest design that works)
1. **One place for read-only files (`resources`).**
   - Today the daemon finds the worker, styles, prompts, fonts and yt-dlp relative to the repo (`fileURLToPath(new URL('../../../…', import.meta.url))` in `paths.ts`, `style.ts`, `core/llm/prompts.ts`, `core/steps/shorts.ts`).
   - A single `resourcesDir()` (core) reads `SNIPSTER_RESOURCES`, set by the app when it starts the daemon; without it (dev), it is the repo root. Every one of those paths goes through it. Pure, tested.
2. **The daemon runs on the app's own Node.**
   - The app spawns its own `Snipster.exe` with `ELECTRON_RUN_AS_NODE=1` and the daemon entry, detached, as today's `start.ts` does with `node`. Verified on this PC: Electron 44's Node is 24.21.0, has `node:sqlite`, and strips TypeScript.
   - Node does not strip types under `node_modules`, so the installed daemon is **bundled to one JS file** (`out/daemon/main.js`) by a second electron-vite build entry, with Node built-ins external. Dev keeps running the `.ts` sources.
3. **The login item starts the installed app.**
   - `login-item.ts` writes `"…\Snipster.exe" --daemon` (instead of `node …\start.ts`) when packaged. The app's main process sees `--daemon`, spawns the daemon detached and exits, so no window opens at sign-in.
4. **Tools on the PATH the daemon sees.**
   - The app puts `resources\bin` (ffmpeg, ffprobe, uv) first on the daemon's PATH.
   - yt-dlp: on first run, `resources\bin\yt-dlp.exe` is copied to `%LOCALAPPDATA%\Snipster\bin\` (writable, so `-U` keeps working) and used from there (`paths.ts` `ytDlp`).
5. **The worker in the data folder.**
   - The worker's sources, `pyproject.toml` and `uv.lock` ship unpacked in `resources\worker` (read-only).
   - uv runs with `UV_PROJECT_ENVIRONMENT=%LOCALAPPDATA%\Snipster\worker-env`, `UV_PYTHON_INSTALL_DIR`, `UV_CACHE_DIR` and `UV_PYTHON_PREFERENCE=only-managed` pointing into the data folder, so the install folder stays clean and an app update keeps the environment.
   - `worker.ts` and `checks.ts` pass `--frozen` and the same env (one builder, `workerEnv()`, tested).
6. **First-run setup.**
   - A small state machine in the daemon: `missing → installing (step, bytes) → ready | failed(reason)`, persisted in the data folder so a restart resumes, and published as events.
   - Steps: copy yt-dlp, `uv sync --frozen`, then the worker's `doctor`.
   - The renderer shows a full-window "Setting up Snipster" screen until `ready`, with Retry on failure. Jobs don't start before `ready`. The transitions are pure and tested.
7. **Switching from the dev setup (once, on the user's PC).**
   - Before the first start, the installed app copies `snipster.db` to `snipster.db.bak-<date>`.
   - It replaces the dev Run entry (same value name), and stops a daemon started by the dev tree (`daemon.json` pid and its children), so two daemons never run.
   - The dev environment stays usable: `pnpm dev` still works, just not at the same time.
8. **Building the installer.**
   - `electron-builder` (new dev dependency, `/add-dependency`) with an NSIS target, per-user, x64.
   - `extraResources`: `bin/` (ffmpeg, ffprobe, uv, yt-dlp), `worker/` (without `.venv`), `styles/`, `assets/fonts/`, core's prompts.
   - The eval, the judge page, fixtures and the CLI tools stay dev-only.
   - `pnpm build:win` builds it into `dist-installer/`.
   - The binaries come from pinned URLs with SHA-256 checks in a script (`scripts/fetch-bin.ts`), not committed to git.
9. **Version and About.**
   - The app version (`1.0.0` for this phase) shows in Settings › App, with the data folder path and "Open data folder".
   - The installer is attached to a GitHub release `v1.0.0` (private repo).

## Licensing (AGPL-3.0)
- ffmpeg from gyan.dev is GPLv3, which is compatible with AGPL-3.0. The installer ships ffmpeg's license and a link to its source in `resources\bin\LICENSES\`.
- uv (MIT/Apache-2.0) and yt-dlp (Unlicense) ship with their license texts too.
- The app shows the third-party licenses in Settings › App.

## Order (each part ends green)
1. 12a: `resourcesDir()` and every path through it; the worker env builder; tests. Dev still works unchanged.
2. 12b: the daemon bundle entry; the app starts it with `ELECTRON_RUN_AS_NODE`; `--daemon` for the login item.
3. 12c: first-run setup (state machine, events, the setup screen), the yt-dlp copy.
4. 12d: electron-builder config, `scripts/fetch-bin.ts`, `pnpm build:win`; install on this PC; the switch from dev (backup, Run entry, stop the dev daemon).
5. 12e: About and licenses in Settings, the docs (`docs/guides/install.md`), the release.

## Files to touch
- **core:** `checks.ts`, `worker.ts`, `llm/prompts.ts`, `steps/shorts.ts`, a new `resources.ts` (+ test).
- **daemon:** `paths.ts`, `style.ts`, `login-item.ts`, `start.ts`, `main.ts`, a new `setup.ts` (+ test).
- **app:** `main/index.ts`, `main/daemon-client.ts` (spawn with the app's Node), `electron.vite.config.ts` (daemon entry), a new `electron-builder.yml`, the setup screen, Settings › App (About).
- **shared:** the setup state and event schema.
- **Root:** `package.json` (`build:win`), `scripts/fetch-bin.ts`, `.gitignore` (`dist-installer/`, `resources/bin/`).

## Tests (written first, run red)
- **Pure:**
  - `resourcesDir()`: the env when set, else the repo root.
  - Every resource path resolves under it.
  - `workerEnv()`: the uv variables point into the data folder.
  - The login command: packaged → `"…Snipster.exe" --daemon`; dev → today's `node start.ts`.
  - The setup state machine: resume after a restart, failure and retry, `ready` only after `doctor` passes.
  - The backup name.
- **Daemon:** jobs don't start until setup is `ready`; setup events are published.
- **Manual, on this PC (the real acceptance):**
  1. Back up, install, start from the Start menu.
  2. Setup finishes.
  3. All data is there: Shorts, posts, channels still connected, stats.
  4. A pasted link becomes Shorts.
  5. Sign out and in: the daemon starts, the dev daemon is gone, only one daemon runs.
  6. Uninstall keeps the data; reinstall picks it up.

## Out of scope (later, with selling)
- Code signing (unsigned for now: SmartScreen shows "More info → Run anyway" once). Azure Artifact Signing is about $10 a month when it matters.
- Auto-update (electron-updater), a payment page and licence keys, macOS and Linux builds.
- Bundling Claude Code, and bundling the multi-GB PyTorch in the installer.

## As built (2026-10-04)
- **As planned:**
  - **12a:** `core/src/resources.ts` finds every read-only file.
  - **12b:** the daemon is bundled by its own Vite build (`vite.daemon.config.ts` → `out/daemon/main.js`), so it isn't a second electron-vite entry that could share chunks. It's started by the app's executable with `ELECTRON_RUN_AS_NODE` (`daemon-env.ts`). `--daemon` is the login item.
  - **12c:** first-run setup (`daemon/src/setup.ts`) with its screen.
  - **12d:** electron-builder (approved), and the switch-over (`switch-over.ts`).
- **Different from the plan:**
  - **The bundled tools** are collected from this PC's tested installs (`scripts/collect-bin.ts`: the gyan.dev ffmpeg on the PATH, mise's uv, the repo's yt-dlp) instead of pinned downloads. That's simpler for the user's own PC; pinned downloads come with selling.
  - **uv's download cache** stays its own (shared) instead of going in the data folder, so a PC that already has PyTorch builds the worker in minutes.
  - **The app's runtime dependencies** moved to dev dependencies, since everything is bundled; the installer ships no `node_modules`.
- **Size:** the installer is 260 MB, mostly the "full" ffmpeg build. A smaller "essentials" build can come later.
- **Checked on the user's PC:**
  1. Installed, and setup was ready.
  2. The dev daemon was stopped and the database backed up.
  3. Start-at-login runs `Snipster.exe --daemon`, and exactly one daemon runs.
  4. All 11 startup checks pass (the GPU worker from the data folder).
  5. A queued stream resumed on the installed daemon.
- **Found and fixed:**
  - The tray icon wasn't packed (now in `files`), and was replaced by the Snipster logo.
  - Setup runs one install at a time (a second "Try again" waits for the first).
  - Any setup error shows as "failed" instead of crashing the daemon.
  - The setup screen shows only once a real step starts, so it doesn't flash on every start.
  - **The taskbar showed Electron's icon.** The app's ID ("Snipster") matched a Start menu entry that development's `electron.exe` had registered. It now uses the installer's ID (`dev.snipster.app`), and the window and notifications carry the logo.
  - **Not Phase 12, found while installing:** YouTube rejects `<` and `>` in a title or description (`invalidDescription`), and a source stream's title ("REACTS -> CLIPS") made 5 uploads fail. `videoResource` now replaces them with ‹ and ›.

## New dependencies
- `electron-builder` (dev, app package): builds the NSIS installer. Asked for with `/add-dependency` before 12d.
- No new runtime dependencies.

## Risks
- **The worker download** is several GB and depends on PyTorch's CUDA index: resumable, with clear errors.
- **Long paths in torch wheels:** the data folder path is short, and the setup screen says to enable Windows long paths if uv reports it.
- **Moving off repo-relative paths** touches files the pipeline depends on. 12a lands first with the full check, and an app job runs end to end in dev before packaging.
