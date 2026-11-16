# Phase 14 – Kick source and Instagram Reels

## Context
This phase starts after Phase 13 closes (13m was skipped). Then the "Current phase" line in
`docs/PROGRESS.md` points to this plan. The user chose this expansion on 2026-11-12:
- Kick as a second streaming source.
- Instagram Reels as a second place to post.
- TikTok is skipped: there is no legitimate payout for a creator based in India.

Research and sources: `docs/plans/2026-11-12-expansion-research.md`.

## Features (built in order; each ends with `pnpm check` green and its own commit)

### [x] 14a. Kick as a source
<!-- Built 2026-11-12. Kick's official API was not needed: the website API's VOD list has `is_live`.
Clips have no VOD offset (`vod_starts_at` is always 0), so they are placed from `created_at`. -->
- New source kind for `kick.com/<slug>`.
- **Live status:** Kick's official API (docs.kick.com, free OAuth app token) says whether the channel
  is live. Wait until the stream ends, like Twitch.
- **VODs and clips:** new VODs and clips with view counts come from Kick's website API, which is
  unofficial. Check its fields with the researcher subagent and validate them with Zod at the boundary.
- **Discovery:** new `core/discovery/kick.ts`, modelled on `core/discovery/twitch.ts`.
- **Clips:** the clips step (`core/steps/clips.ts`) also fills `clips.json` for Kick VODs, so 13h's
  clip slots work for Kick.
- **Download:** yt-dlp `kick:vod` (`core/ytdlp.ts`). The extractor breaks often (yt-dlp #14444,
  #17764, #17917), so add a "Kick download failed: update yt-dlp" alert.
- `allowed=false` sources are never fetched, as everywhere.
- **Tests:** URL parsing, discovery from `fixtures/kick/`, mapping of clips.

### [ ] 14b. Instagram account connect
<!-- Deferred by the user on 2026-11-14, with 14c. -->
- **One-time setup by the user:** link the Instagram professional account (Creator or Business) to a
  Facebook Page, in the Instagram app.
- **Meta app:** in dev mode. Standard Access is enough for our own account, so no App Review.
- **Login:** Facebook Login for Business OAuth in the daemon, with `instagram_basic`,
  `instagram_content_publish` and `pages_read_engagement`.
- **Token:** the long-lived token stays in the daemon, like the YouTube refresh token.
- **Settings screen:** connect and reconnect, with a `needs_reconnect` status like `Channel` in
  `shared/posting.ts`.
- **Tests:** token exchange and refresh, from `fixtures/instagram/`.

### [ ] 14c. Instagram Reels auto-posting
- **Queue:** each Short scheduled for YouTube also gets an Instagram post in the same queue.
  `shared/posting.ts` gets a platform field.
- **Upload:** `media_type=REELS`, as a resumable upload from the laptop. This upload only works with
  Facebook Login for Business, and it means no public hosting is needed.
- **Publish flow:** create the container, poll `status_code` until it is `FINISHED`, then call
  `media_publish`. The caption is the YouTube title plus its hashtags.
- **Limits and retries:** respect the limit of 100 API posts per 24 h (check
  `content_publishing_limit`). Retry the way the YouTube poster does.
- **Tests:** the post state machine and the limit, replayed from fixtures.

## Known risks
- Instagram pays nothing per view in India. The only built-in income is Gifts (500 followers,
  $0.01 per Star).
- Instagram doesn't recommend accounts that mostly repost content they didn't "meaningfully change".
  Watch the reach of the first 20 Reels.
- Kick's website API can change without notice, because it is not official.

## Not in this phase
- TikTok (see the research doc).
- Instagram analytics in the learner.
- Kick chat replay.

## Verification
- `pnpm check` green after every feature, then the `simplifier` subagent.
- 14a: one real Kick VOD through `pnpm snip inspect`. `clips.json` is filled and a Short renders.
- 14b: connect a real account in Settings. The status shows connected after a daemon restart.
- 14c: one Short posts to YouTube and to Instagram Reels, and the Reel is public.
