# Marketing samples via Drive

## Goal
Clip a prospect's stream as unposted samples: Shorts from a source with posting off never reach
YouTube, and after I approve them upload to Google Drive with
a share link I paste into an email (docs/plans/clipper-plan.md §5, §7; product-plan §12 Sources,
§6 S9).

## Smallest design that works
- **Post switch.** `sources.post` (default on). The posting gate (`postable`) also requires
  `c.post`. Prospect sources are added without a channel link, so discovery never checks them.
- **Drive sign-in.** Reuse the PKCE flow in `connect.ts` + `youtube/oauth.ts` with a scopes
  argument and the `drive.file` scope. The refresh token is stored via `writeSecret('drive')`.
- **Delivery loop.** `deliveryTick` runs after `postingTick` every 5 min (loops.ts).
  - Pure `dueUploads(shorts, uploads)`: approved Shorts from posting-off sources, not uploaded,
    attempts < 5.
  - I/O `uploadShort`: find or create `Snipster/<source name>`, resumable upload, `anyone:reader`
    permission, read `webViewLink`.
  - Saved in a new table `drive_uploads(job_id, nn, file_id, link, attempts, error, updated_at)`.
  - The 5th failure adds an alert (`addAlert`).
- **Links list.** The clip list carries `driveLink`. The job's Shorts view shows
  "Short N – link [Copy]".

Build order (each step checked before the next; my channels must post exactly as before):
1 switch + gate (done) · 2 Drive sign-in · 3 loop + table + alert · 4 links list.

## Files to touch
Existing:
- shared: `source.ts` (`post`), the Clip schema (`driveLink`), the secret names.
- core: `db/open.ts` (migration), `db/sources.ts`, `posting/plan.ts`, `youtube/oauth.ts` (scopes argument), `index.ts`.
- daemon: `posting-data.ts`, `connect.ts`, `api-channels.ts` or a sibling
  route, `api-jobs.ts`, `loops.ts`.
- app: `SourceDrawer.tsx` + `Sources.tsx` (switch), `AccountsSection.tsx` (Connect Drive), the
  job's Shorts view (links).

New: `core/src/drive/due.ts` (pure), `core/src/drive/upload.ts` (I/O), `core/src/db/drive.ts`,
`daemon/src/delivery.ts`, `fixtures/drive/*.json`.

## Tests to write
- plan: does not plan a Short whose source has posting off, even if approved or verdict `post`.
- sources: keeps `post` on save and read; sources that already exist read as posting on after the
  migration.
- due: picks only approved Shorts from posting-off sources; skips uploaded, held, unapproved and
  5-attempt Shorts.
- upload (fake-http + fixtures/drive):
  - creates the streamer folder once and then reuses it;
  - sets the anyone-reader permission;
  - returns the link;
  - throws `DriveError` on a non-2xx response.
- delivery tick: a failure counts an attempt; the 5th adds one alert; a success saves the link.

## Out of scope
A marketing caption style (deferred 2026-10-11: captions stay as they are), sending email, deleting or re-uploading on re-render, removing from Drive when an uploaded Short
is later rejected (I approve carefully before emailing; if needed later: trash, not delete), client profiles, per-job switches, billing
(Dodo payment link, no code), other platforms.

## New dependencies
None: Drive v3 over the existing `Http`/fetch + Zod.

## Removing Drive later
Drive delivery is temporary (until client delivery is designed). Every Drive-only file starts with
a "Temporary" comment pointing here. To remove it:
- Delete: `core/src/drive/`, `core/src/db/drive.ts`, `daemon/src/connect-drive.ts` (+ test),
  `daemon/src/delivery.ts` (+ test), `fixtures/drive/`, `app/.../settings/DriveRow.tsx`.
- The `drive_uploads` table (core `db/open.ts`): migrations are append-only, so leave it or add a
  `DROP TABLE drive_uploads` migration.
- Undo the wiring: `DriveTokenSchema` and `drive` in `CredentialsStatusSchema` (shared
  `posting.ts`, `index.ts`); `'drive'` in `SecretName` (core `db/settings.ts`); the
  Drive exports in core `index.ts` (`driveAuthUrl`, `dueUploads`, `MAX_DRIVE_TRIES`,
  `uploadShort`, `listDriveUploads`, `saveDriveLink`, `countDriveFailure`); the `drive` loop in
  daemon `loops.ts`; `connectDrive` in daemon `api-http.ts`,
  `api-channels.ts`, `api.ts`, `main.ts`, `api-test-kit.ts`, `api-posting.test.ts`; `connectDrive`
  in app `preload/api.ts`, `preload/index.ts`, `main/daemon-calls.ts`; `DriveRow` in
  `AccountsSection.tsx`.
- Links list: delete `app/.../queue/DriveLinks.tsx`; undo `driveLink` (shared `ClipSchema`, daemon
  `api-jobs.ts` + test, app `needs-you.test.ts`), `DriveLinks` in `Queue.tsx`, the "On Drive"
  badge in `Decided.tsx`, and the `clips` publish in `delivery.ts` (the `clips` change event can
  stay).
- Keep: the per-source "Post to YouTube" switch (useful on its own).
