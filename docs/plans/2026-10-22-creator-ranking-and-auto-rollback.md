# Creator ranking in discovery + automatic style rollback

## 1. Goal
- **Creator ranking:** each night's search clips the stream most likely to get views, not just the newest one. Creators with good Shorts go first, and creators never clipped get one try, most-followed first.
- **Automatic rollback:** a learned style that does worse than the one it replaced is switched back without anyone pressing a button.
- See product-plan §10 Sources and §6 S13 Learn.

## 2. Smallest design that works
**Ranking** (replaces `freshestFirst` in `daemon/src/discovery.ts`):
- Each source's score comes from its posted Shorts' **latest** numbers (`post_stats`, refreshed every 6 h, not only the final ones), so it is never a week stale.
- Pure function `orderFound(found, info)` in core puts the found streams in this order:
  1. Each creator's newest stream before anyone's second stream. This is kept from today, so one busy creator can't fill the night.
  2. **Never clipped** (no job ever): followers, highest first. Every new creator gets one try.
  3. **Clipped, with ≥ 3 Shorts that have numbers:** average views, highest first.
  4. **Clipped, numbers not in yet:** the median score of the other creators found that night, so it isn't tried again blindly.
  5. Ties: the newest stream first.
- I/O edge: followers are fetched only for never-clipped sources that found a stream this check.
  - Twitch: `channels/followers?broadcaster_id=…` (`total` comes with the app token, checked 2026-10-22).
  - YouTube: `channels.list part=statistics`, 1 quota unit per source.
- `ponytail:` this is greedy after one try per creator, with no further exploration. A one-off bad night can bury a creator. Upgrade to a bandit-style "try again now and then" if the Stats screen shows that happening.

**Auto-rollback** (in the learner's run, which already happens every 6 h):
- Pure function `shouldRollBack(newest, previous)`. It is true when all of these hold:
  - the niche's newest learned version is the active one;
  - it hasn't been judged yet;
  - it has ≥ 10 Shorts with final stats;
  - its average view % is below the average of the version it replaced (the next older one, or the checked-in profile).
- Then the learner:
  - calls `setActiveStyle(previous)`;
  - marks the version judged;
  - raises the alert "Rolled back the <niche> style: X% watched vs Y% before".
- It also marks a version judged when the version passes (the checks are otherwise the same). So once a version is judged, picking it by hand in Stats is never overridden.
- The per-version averages reuse `versionSummaries` and the stats rows from `daemon/src/api-stats.ts`. They move to `learn-data.ts`, so the Stats screen and the rollback read the same numbers.

## 3. Files to touch
- `packages/core/src/discovery/twitch.ts`: + `twitchFollowers`.
- `packages/core/src/discovery/youtube.ts`: + `youtubeSubscribers` (batched).
- `packages/core/src/learn/label.ts`: + `shouldRollBack`, next to `shouldLearn`.
- `packages/core/src/db/open.ts`: migration with `style_versions.judged INTEGER NOT NULL DEFAULT 0`.
- `packages/core/src/db/styles.ts`: `judged` read/write.
- `packages/daemon/src/discovery.ts`: gathers scores and followers, uses `orderFound`, and `freshestFirst` is deleted.
- `packages/daemon/src/learner.ts`: runs the rollback check per niche.
- `packages/daemon/src/api-stats.ts` → `learn-data.ts`: moves the rows and `versionSummaries`.
- New: `packages/core/src/discovery/order.ts` (pure, with tests).
- `docs/PROGRESS.md`.

## 4. Tests to write
- `orderFound`:
  - puts a never-clipped creator first, most followers first, when there are several;
  - ranks clipped creators by average views;
  - gives a clipped creator without numbers the niche median;
  - takes each creator's newest stream before anyone's second;
  - breaks ties by the newest stream.
- `shouldRollBack`:
  - false under 10 final Shorts, when the version isn't the newest or isn't active, or when it's already judged;
  - true when its average is below the previous one's;
  - false when it's equal or higher.
- Discovery (fake http, as in `discovery.test.ts`): queues Kai over a fresher stream from a low-view creator; asks for followers only for never-clipped sources.
- Learner (as in `learner.test.ts`): rolls back and raises the alert; never undoes a manual pick after a version is judged.
- Fixtures: none new. The test kit's fake http and DB rows are enough.

## 5. Out of scope
- A separate gaming channel and niche.
- Teaching the style learner to tell "who" from "how" (per-creator normalisation). Ranking already steers away from weak creators.
- A margin or significance test on rollback (plain "below"). Add one if rollbacks flip on noise.
- Using rejects in learning (product-plan §6 says it happens; it doesn't).

## 6. New dependencies
None.
