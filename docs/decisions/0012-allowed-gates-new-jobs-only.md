# 0012. A source's Allowed switch stops new jobs, not Shorts already made
Date: 2026-11-17
Status: accepted

## Context
Allowed meant "nothing is processed or posted from this source". On 2026-11-15 the user asked to
turn off every source not streaming GTA 6, to focus the channel, and 58 sources were set not
allowed. Their approved Shorts stayed in Review › Approved as "Waiting for a slot" and never posted.
The user expects a Short that was approved to post, even if its source was turned off later.

## Decision
Allowed decides only whether Snipster clips a source: discovery skips it, and a new job from it is
refused (when it's created and again before it runs). Posting and the Drive upload no longer read
Allowed. A source's "Post to YouTube" switch still stops its Shorts, including mid-run. Rejecting a
Short is how you keep one from going up.

## Consequences
- Turning a source off no longer cancels its scheduled posts.
- To drop a creator's existing Shorts, reject them (or turn "Post to YouTube" off on the source).
