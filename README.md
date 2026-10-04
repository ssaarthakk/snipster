<p align="center">
  <img src="assets/brand/logo.svg" width="96" height="96" alt="Snipster logo">
</p>

<h1 align="center">Snipster</h1>

<p align="center">
  <strong>An autonomous AI clipping studio that runs on your own PC.</strong><br>
  Long streams and videos in, finished vertical Shorts out: found, edited, checked, posted, and improved by their own results.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-d4ff3f?style=flat-square"></a>
  <img alt="Platform: Windows" src="https://img.shields.io/badge/platform-Windows%2011-0a0a0b?style=flat-square">
  <img alt="Status: alpha" src="https://img.shields.io/badge/status-alpha-ff9f0a?style=flat-square">
  <img alt="Built with Electron, React and Tailwind" src="https://img.shields.io/badge/app-Electron%20%C2%B7%20React%20%C2%B7%20Tailwind-161618?style=flat-square">
  <img alt="Powered by Claude" src="https://img.shields.io/badge/judgment-Claude-161618?style=flat-square">
</p>

---

Snipster watches the creators you allow, finds the best moments in their new streams, and cuts them into captioned 9:16 Shorts. It reviews every Short visually before it posts, uploads to YouTube on a schedule, pulls the stats back, and relearns its editing style from what your audience actually watched.

Once you trust it, it runs with no human in the loop. When it isn't sure, it holds a Short for you to review instead of posting it.

> [!NOTE]
> Snipster is a personal tool under active development. It runs on Windows 11 with an NVIDIA GPU.
> Only clip creators you have permission to clip, and credit them (Snipster adds the credit to every upload).

## Screenshots

<p align="center">
  <img src="docs/images/home.png" alt="Home: what needs you, the running job, the next post, stats and autonomous mode" width="900">
</p>

<table>
  <tr>
    <td width="33%"><img src="docs/images/queue.png" alt="Queue: a job's five phases, the running step and its live log"></td>
    <td width="33%"><img src="docs/images/posts.png" alt="Posts: the week ahead and each day's uploads on both channels"></td>
    <td width="33%"><img src="docs/images/sources.png" alt="Sources: the creators Snipster watches, with their cam boxes and Allowed switches"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Queue</b>: five phases, live progress and log</sub></td>
    <td align="center"><sub><b>Posts</b>: the week ahead, on both channels</sub></td>
    <td align="center"><sub><b>Sources</b>: allowed creators and cam boxes</sub></td>
  </tr>
</table>

## Highlights

- **Finds the moments.** Claude reads the full transcript three times through different lenses (story, emotion, short-form hooks). A pairwise tournament ranks the candidates.
- **Edits like a clipper.**
  - Every cut is planned as an edit list keyed by word indices; code turns it into exact times and crops.
  - Word-timed captions; the facecam or VTuber avatar framed on top, the gameplay below.
  - Dead air removed, and a hook in the first seconds.
- **Checks its own work.** Rendered frames are reviewed visually, then a strict safety gate posts the Short, or holds it with its reasons (copyright music, personal info, a cut-off ending…).
- **Posts on a schedule.**
  - Two YouTube channels (streamers and VTubers), with posting times you choose.
  - Uploads go up private with a publish time, so they go out even when the PC is off.
- **Learns.** Each Short's first-week stats label the winners and losers, and every week each channel relearns its style from them. You can roll back to any earlier version.
- **Fast.** It downloads the audio first and fetches video only around the designed Shorts: about an hour for a long stream, instead of four.
- **Autonomous.** It checks your allowed sources for new streams and clips them overnight. It waits out Claude usage limits instead of failing, and resumes any job from its last finished step.
- **A real desktop app.**
  - Home, Review (player, grid and keyboard shortcuts), Queue, Posts, Stats, Sources and Settings.
  - Dark and light themes, and it runs in the tray.

## How it works

```
 link or new stream ─▶ audio ─▶ transcript, speakers, audio events ─▶ moments (Claude, 3 lenses)
        ─▶ ranking tournament ─▶ edit design (Claude) ─▶ video sections ─▶ faces, shots, reframing
        ─▶ render (ffmpeg) ─▶ visual review ─▶ safety gate ─▶ schedule ─▶ YouTube ─▶ stats ─▶ learning
```

| Part | What it does |
| --- | --- |
| `packages/app` | Electron + React 19 + Tailwind 4 desktop app. It talks to the daemon only. |
| `packages/daemon` | Background service: the SQLite database, the job queue, the poster, discovery and learning. |
| `packages/core` | Pipeline steps, Claude calls, edit lists, rendering, YouTube and the database. |
| `packages/shared` | Zod schemas and types, the single source of truth. |
| `worker/` | Python analysis: WhisperX transcription, pyannote speakers, MediaPipe faces, audio events. |

Claude does the judgment: finding, ranking, designing, reviewing and judging. Code does everything exact: timestamps, crop geometry, rendering. More in [docs/architecture.md](docs/architecture.md) and the [decision records](docs/decisions).

## Install

Download **Snipster Setup** from the latest [release](https://github.com/ssaarthakk/snipster/releases) and run it. On first start, it sets up the AI models (several GB, once).

**You need:**
- Windows 11 and an NVIDIA GPU;
- [Claude Code](https://docs.claude.com/en/docs/claude-code), logged in.

The details are in [docs/guides/install.md](docs/guides/install.md).

## Getting started (development)

**You need:**
- Windows 11 and an NVIDIA GPU (for transcription and face tracking);
- [mise](https://mise.jdx.dev) (it installs the pinned Node, pnpm, uv, gitleaks and lefthook);
- [Claude Code](https://docs.claude.com/en/docs/claude-code), installed and logged in;
- ffmpeg on the PATH.

```bash
mise install
pnpm install
uv sync --directory worker      # the ML worker (downloads PyTorch with CUDA)
pnpm check                      # lint, types, tests, unused code, Python checks
mise exec -- pnpm dev           # start the app (it starts the daemon)
```

To post to YouTube, follow [docs/guides/youtube-setup.md](docs/guides/youtube-setup.md) (Google Cloud project, OAuth client, and an optional Twitch app for finding new streams).

To build the installer yourself: `pnpm build:win` (see [docs/guides/install.md](docs/guides/install.md)).

## Roadmap

| Phase | | Status |
| --- | --- | --- |
| 0 | Scaffold, tooling and guardrails | ✅ |
| 1 | Media analysis: transcript, speakers, faces, audio events | ✅ |
| 2 | Moment engine and eval against creators' own clips | ✅ |
| 3 | Edit lists, reframing, captions and rendering | ✅ |
| 4 | Niche style profiles | ✅ |
| 5 | Visual review and the safety gate | ✅ |
| 6 | Desktop app | ✅ |
| 7 | YouTube posting and autonomy | ✅ |
| 8 | Learning loop and stats | ✅ |
| 9 | Speed: audio first, video only where needed | ✅ |
| 10 | Hardening | ✅ |
| 11 | Redesign | ✅ |
| 12 | Standalone Windows app (installer) | ✅ |

Progress notes for every phase are in [docs/PROGRESS.md](docs/PROGRESS.md), and the full product plan is in [docs/product-plan.md](docs/product-plan.md).

## Contributing

Issues and ideas are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) first. Security issues go through [SECURITY.md](SECURITY.md).

## License

Snipster is free software under the [GNU Affero General Public License v3.0](LICENSE). If you run a modified version as a service for others, you must share your changes under the same license.

Third-party tools keep their own licenses: ffmpeg (GPL), yt-dlp (Unlicense), WhisperX (BSD-2-Clause), pyannote (MIT), MediaPipe (Apache-2.0). Claude is used through your own Claude Code login.
