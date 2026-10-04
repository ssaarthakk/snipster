# Phase 11: redesign

## Goal
Rebuild every screen of the app from the user's mockup (`snipster-prototype.html`, 2026-10-04) so Snipster looks and feels like a polished desktop app. Every function stays the same (product-plan §12). It stays React 19 + Tailwind CSS 4, with no component library.

## What the mockup changes
- **The look:**
  - a near-black palette with a lime accent, and a light theme;
  - hairline borders and soft card shadows;
  - Segoe UI Variable, the Windows system font (no web fonts, so the CSP stays as is);
  - outline icons drawn as inline SVG.
- **Navigation:**
  - The main screens are Home, Review (today's Clips), Queue, Posts and Stats. Sources and Settings sit under "Setup".
  - The sidebar shrinks to icons below 1100 px wide.
  - **Channels** moves into Settings › Accounts.
  - **Startup checks** moves into Settings › System checks, plus a one-line status in the sidebar.
  - **Alerts** becomes a bell that opens a drawer.
- **Home:**
  - a "Needs you" list: Shorts to review, a channel to reconnect, a Short to publish in Studio, a failed job;
  - three tiles: the running job, the next post, and the stats;
  - an Autonomous mode card;
  - **Clip a stream** opens a sheet. Ctrl+V anywhere opens it too, and the creator is detected from the link.
- **Review:**
  - **Player mode:** a large 9:16 video, the creator and channel, its length, where in the stream the moment is, the stream's title, and the safety check's verdict with its reasons. Below it, when the Short would post if approved, a filmstrip, and Approve or Reject with Undo.
  - **Grid mode.**
  - **Approve all cleared Shorts**, a summary when you're done, and a channel filter.
  - The **Approved** and **Rejected** tabs show the posting slot or state, with Restore.
  - **Keys:** A, R, U, O, ←/→, J/K and Space.
- **Queue:**
  - job cards with the creator, the stream's title and length, and when it was added;
  - 5 phase bars: Fetch, Understand, Find moments, Edit, Check;
  - the running step's progress and time left;
  - Show log, All steps, Retry, and "Free N GB";
  - a collapsible Finished list.
- **Posts:**
  - a 7-day strip with the counts per day;
  - the posts grouped by day;
  - state badges, Open in Studio and Cancel;
  - a banner when posting is paused.
- **Stats** (per channel):
  - the next learning round, with Learn now;
  - a chart of each Short's % watched, grouped by style version with each version's average;
  - the style versions, with notes and Use this version;
  - a sortable table of published Shorts with Winner and Loser badges.
- **Sources:**
  - a searchable table with a niche filter, cam box status, an Allowed switch on each row, and a "one-off links" section;
  - editing in a side drawer, where the cam box is drawn on a real frame (the existing picker, restyled).
- **Settings:**
  - one page with a section menu: Posting (the on/off switch, times, presets), Automation, Claude models, Output, Accounts, System checks, App (start at login, theme);
  - a sticky "Unsaved changes" bar, and Ctrl+S to save.
- **Everywhere:**
  - toasts with Undo, confirm dialogs, and a keyboard shortcuts sheet (?);
  - keys 1–5 switch screens;
  - empty, loading and error states.

## Smallest design that works
1. **Foundation** (`renderer/src/styles.css`, `components/`):
   - **Tokens:** CSS variables for both themes, mapped into Tailwind 4 with `@theme` (`bg`, `surface`, `fg`, `fg2`, `fg3`, `accent`, `ok`, `warn`, `bad`, `line` …).
   - **Shared classes** for card, field, toolbar, sheet and hud.
   - **A small component set:** Button, Badge, Toggle, Segmented, Stepper, Bar, Kbd, Icon, Avatar, EmptyState, ErrorState, Skeleton, Overlay (modal and drawer), Confirm, Toasts.
   - **Shell:** Sidebar, Toolbar (title, subtitle, actions), the screen router, and the theme (kept in localStorage, applied to `<html>`).
2. **Screens:** each one is rebuilt on the components, on the same daemon calls. Pure view logic sits in `lib/` and is unit-tested:
   - mapping steps to phases;
   - the week strip;
   - the "Needs you" rows;
   - the chart's geometry;
   - the shortcut map;
   - slot and date formatting.
3. **The little the mockup needs from the daemon**, tested API-first:
   - `/clips` gains: creator (source name), niche, moment time (where the Short starts in the stream), and the stream's title.
   - `/jobs` gains: the stream's title and length, the number of Shorts made, and the bytes that "Free space" would release.
   - `GET /posts/next-slot?niche=`: when a Short of that channel would post if approved now (the planner's free slots).
   - `POST /posts/:id/retry`: a failed post is scheduled again.
4. **Kept out on purpose:**
   - **Twitch secrets aren't shown** in the app. The mockup displays the ID and secret, but secrets never reach the renderer (ADR-0008); it says "Saved" with Replace instead.
   - **No "clips folder" setting** (the data folder is fixed).
   - **No upload percentage** (the poster doesn't report one).
   - **No seek buttons on the verdict's reasons** (the judge doesn't give timestamps).
   - **Alerts** link to the screen that fixes them (Reconnect → Accounts, Studio → Posts, failed job → Queue).

## Order (each part ends green and is shown to the user)
1. 11a: the foundation and shell (tokens, components, sidebar, toolbar, theme, toasts, overlays, alerts drawer).
2. 11b: Review and Home (with the clip sheet and paste).
3. 11c: Queue and Posts.
4. 11d: Stats, Sources and Settings (with Accounts and System checks).
5. 11e: keyboard shortcuts, empty, loading and error states, then a click-through of every screen in the running app.

## Files to touch
- **Existing:**
  - `app/src/renderer/src/{App.tsx,styles.css,components/ui.tsx,lib/*}`
  - every file in `screens/*`
  - `app/src/preload/api.ts`, `app/src/main/daemon-calls.ts`
  - `shared/src/api.ts` (clip and job views)
  - `daemon/src/{api-jobs,api-posts,api}.ts`
- **Removed:** `screens/Channels.tsx`, `screens/Alerts.tsx`, `screens/Checks.tsx` (they're folded into Settings and the drawer), and `Clips.tsx` (now Review).
- **New:**
  - `components/{icons,button,badge,controls,overlay,toast,shell}.tsx`
  - `screens/review/*`, `screens/queue/*`, `screens/stats/*`, `screens/settings/*`
  - `lib/{phases,week,needs-you,chart,shortcuts}.ts` and their tests

## Tests to write (first, run red)
- **Pure (vitest):**
  - each pipeline step belongs to exactly one phase, and a phase's state comes from its steps;
  - the week strip counts posts per day and channel;
  - "Needs you" lists only what applies;
  - the chart puts points, version averages and dividers where they should be;
  - the shortcut map ignores typing in fields;
  - the next-slot text says "today", "tomorrow" or a date.
- **API:**
  - `/clips` returns the creator, niche, moment time and stream title;
  - `/jobs` returns the title, length, Short count and freeable bytes;
  - `/posts/next-slot` returns the next free slot, or null when there's none;
  - a failed post's retry schedules it again, and any other post's retry gives 409.
- **Manual, in the app:** every screen in dark and light, at 1280×800 and 1024×700. A full review session with the keyboard; editing a source's cam box; saving settings.

## Out of scope
- New product features beyond the mockup's.
- Animations beyond the mockup's simple ones (no motion library).
- Packaging (Phase 12).

## New dependencies
None. The icons are inline SVG, the chart is hand-drawn SVG, and the font is the system's.

## As built (2026-10-04)
- **One pass, not five parts:** after 11a (the shell) the user saw no difference, so every screen was rebuilt at once and checked against screenshots of the mockup.
- **Daemon:** `/clips` adds niche, moment start, stream title and `videoDeleted`; the job log adds the title; `POST /posts/:id/retry`; `changed: settings` events. Instead of `GET /posts/next-slot`, the app works out "if approved, posts …" from the posts and posting times it already has (`lib/review.ts`, the poster's rule). The freeable bytes per job were left out (Free space shows the bytes after freeing).
- **Added on the user's asks:** no menu bar; the Approved / Rejected preview; day cards filter Posts; dark dropdowns; Settings › Storage (videos of public Shorts, leftover job folders); `ScreenBoundary` and `app.log` for renderer errors.
- **Kept out, as planned:** Twitch secrets shown (only "Saved"), clips folder, upload percent, seek buttons on the verdict's reasons.
