# What makes a gaming Short perform (research, 2026-11-17)

Input for the quality bar (docs/plans/2026-11-17-quality-bar.md). It extends
2026-09-28-viral-clips.md for game streams (GTA). **Caveat:** almost all of it comes from clipping-vendor
blogs (AutoClip, Eklipse, Opus, AIR). No independent dataset ranks GTA moment types or lengths, and
YouTube publishes no thresholds. Treat every trait as a heuristic to calibrate on our own channel's
viewed-vs-swiped and average % viewed.

## Findings
- **Moment types.** Physics fails and chaos (car and ragdoll fails, heists going wrong) get the most
  reach because they need no context. Working channels run about 70/30 physics to RP. A genuine surprise
  caught on the facecam is called the most reliable format. RP character moments build loyal audiences but
  need setup. A 4–8 h RP stream is estimated to hold only ~5 genuinely funny minutes, which argues for a
  bar rather than a fixed count. ([AutoClip](https://autoclip.dev/blog/how-to-clip-gta-funny-moments),
  [Eklipse](https://blog.eklipse.gg/streaming-tips/gta-rp-moments.html)) Clutch plays, glitches and story
  reveals are not ranked by any credible source.
- **Structure.** Setup 2–4 s, then the turn, then end on the reaction. Chaos runs 12–30 s, RP 30–45 s if
  the first 4 s hold. Use an on-screen title under 7 words that doesn't give away the punchline (AutoClip). The
  length evidence conflicts (45–60 s vs 13 s or 60 s), so length is set per moment type, not as one rule.
- **Correction to the 2026-09-28 note.** The Shortimize page cited there for "under 30 s ≈ 65% viewed vs
  ≈ 50% for 30–60 s" doesn't show that figure. Treat it as unverified.
  ([Shortimize](https://www.shortimize.com/blog/youtube-shorts-retention-rate))
- **YouTube's signals.** "Viewed vs swiped away" has been in Analytics since 2023. YouTube says thresholds
  aren't public and "the audience is the algorithm"
  ([SEJ](https://searchenginejournal.com/youtube-explains-how-shorts-algorithm-works/494953),
  [YouTube Help](https://support.google.com/youtube/answer/12220281)). Since 2025-03-31 a view counts
  at the start or a replay. The "75–80% viewed" target is third-party only. There's unconfirmed analyst
  talk that Shorts older than ~28 days lose impressions
  ([SEJ](https://www.searchenginejournal.com/youtube-shorts-algorithm-may-now-favor-fresh-over-evergreen/562661/)).
- **Fewer but better.** YouTube says better content over many low-quality videos, but qualitatively. No
  primary source shows that weak Shorts suppress a channel. Cadence advice conflicts (1/day to 3–4/day;
  [AIR](https://air.io/en/youtube-hacks/how-often-should-you-post-shorts-to-grow-faster)).
- **GTA 6 launch.** Rockstar is press-reported to take down videos showing the ending, cutscene or
  story-dialogue compilations, and major reveals, while allowing non-spoiling gameplay clips
  ([finalboss.io](https://finalboss.io/gta-6-spoiler-takedowns-what-rockstar-targets-and-safer-coverage)).
  Take-Two sent DMCA takedowns on leaked footage in Aug 2026. The user kept spoilers allowed
  (2026-11-16, kept 2026-11-17).

## Rules built from it (the grade prompt, `grade-system.md`)
1. `strong` only when the payoff comes within ~4 s of its setup and the clip can end on the reaction.
2. Chaos and a facecam surprise need no context, so they lean strong. RP is strong only when its setup is
   self-contained in under ~10 s.
3. Needing earlier context, talk without a payoff, or trailing off means `weak`.
4. Length by kind: chaos, reaction and clutch 12–30 s; RP 30–45 s; talk 15–35 s (`KIND_LENGTH_S`).
5. No fixed count per VOD: only strong moments, up to the Settings cap.
