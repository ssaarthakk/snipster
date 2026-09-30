# 0007. Niche style profiles guide Claude; captions and render settings stay yours

Date: 2026-09-30 · Status: accepted

## Context
Phase 4 (product-plan §8) teaches Snipster what works in a niche from the most-viewed Shorts of clip channels. There will be two channels, each covering many creators:
- **streamers:** famous Twitch and Kick streamers;
- **vtubers:** famous VTubers.

The product plan also had Claude read caption styles from reference frames and drive render settings (zoom cadence, caption case and colours) from the profile. Your Phase 3 choices contradict that: clean captions, no pop, no emphasis colours.

Finding reference Shorts:
- YouTube's Shorts search filter returns nothing through yt-dlp for most queries, because YouTube serves a layout yt-dlp can't parse.
- Plain `ytsearch` mostly returns long compilations.
- Channel `/shorts` tabs list reliably, with view counts.

## Decision
- **One profile per niche** (`styles/<niche>.profile.json`, checked in), built by `pnpm snip style <niche>` from `styles/<niche>.json`:
  1. List a set of clip channels.
  2. Take the most-viewed of each channel's latest Shorts, the same number per channel.
  3. Download, transcribe and cut-detect each reference.
- **Code measures, Claude describes:**
  - Code measures length, cuts per 10 s, words per second, first-word time and pause length, and keeps the p25/median/p75 per niche.
  - One Claude call reads the transcripts, titles, views and measurements. It writes the moment types, hook patterns, title patterns, notes, and 3 annotated examples.
- **Where the profile is used:** only in prompts.
  - The design step gets a style block.
  - The third discovery pass becomes a niche lens.
  - Code bounds (12–60 s), captions, and the punch-in cadence stay as they are. Changing them is your call, informed by the measured pacing that `pnpm snip style` prints.
- **No image analysis:** captions and colours are yours, so frames aren't needed.
- **Downloads:** YouTube's bot check blocks yt-dlp's default clients on this connection. Fetch retries with the mobile web client, which gets through at lower resolution; that's enough for analysis. Cookies remain the Phase 7 fix.

## Consequences
- A profile change reruns only the niche lens, merge, rank, design and render. The story and emotion passes stay cached.
- Profiles are reproducible and reviewable in diffs. A rebuild picks up the niche's newest top Shorts.
- References are analyzed and never reposted. Their files live only in the local jobs folder.
- Phase 8 blends your own analytics into the profile; this ADR covers only the reference-based profile.
