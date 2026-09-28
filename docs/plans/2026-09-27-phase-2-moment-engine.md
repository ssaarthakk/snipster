# Phase 2 – Moment engine + eval (S5–S7)

## Goal
`pnpm snip run <url>` goes on from the Phase 1 analysis to a ranked list of clip candidates. `pnpm eval` measures how many of a creator's own official Shorts we find and how high we rank them (product-plan §6 S5–S7, §13). The eval episodes are also the Phase 1 real-footage check.

## Smallest design that works
New steps are appended to `mediaSteps`. Each one is cached like the Phase 1 steps. Claude steps put their prompt text, model and effort in `params`, so editing a prompt re-runs only that step and the steps after it.

| # | Step | How | Output |
|---|---|---|---|
| 11 | `metadata` | `yt-dlp --dump-single-json --skip-download`, keeping only title, description, channel and upload date. For a local file, the title is the file name | `metadata.json` |
| 12–14 | `discover-story`, `discover-emotion`, `discover-shorts` | pure `taggedTranscript()` + prompt → `runLlm` → 12–20 candidates as **sentence-index ranges** (score, hook, payoff, needsContext, why). The story pass also names speakers from the title, description and transcript | `candidates/<lens>.json` |
| 15 | `merge` | pure: indices → times; merge candidates that overlap > 50% of the shorter one, and keep all their reasons; +10 consensus bonus per extra pass; drop needsContext, speech span outside 15–90 s, or > ⅓ low-confidence words; keep the top 16 | `merged.json` |
| 16 | `rank` | pure `tournament.ts` (Swiss pairing with no rematches, a bye for odd counts, points, and a seeded RNG for A/B order) + an I/O loop: 4 rounds, one call per round for all pairs, then one call that re-asks the **close** pairs in reverse order. If the two answers disagree, it's a tie | `ranking.json` |

- **Tagged transcript** (pure): `[142] (12:04–12:09) Alex (SPEAKER_01): … [LOUD] [LAUGHTER 1.8s] [SMILE] [LOW-CONF]`.
  - `LOUD` means ≥ 6 LU above the episode median.
  - An audio event is tagged when it starts inside the sentence or ≤ 1.5 s after it.
  - Face tags need a smile or surprise ≥ 0.6.
- **Every kind of video, not only podcasts** (for example a MrBeast-style challenge video):
  - Prompts are genre-neutral. A moment can be a story, insight, reveal, stunt, fail, reaction or payoff. The title and channel tell Claude what kind of video it is.
  - Non-speech stretches become lines of their own, so action without talking can be picked: `[—] (14:02–14:09) no speech: cheering, music, 6 cuts`.
  - Each sentence is tagged `[FAST-CUTS]` when shots change ≥ 1 per second.
  - Audio events gain screaming, gasp, explosion and crowd (AST AudioSet classes, worker label list only).
  - Limit: a purely visual moment with no sound cue stays invisible to text. The eval set gets one visual-heavy video. If its recall is clearly lower, the next step is a frames lens: a storyboard of the top candidates for Claude to Read. That costs more quota, so we measure first.
- **Schemas:** the discover schema is built per episode (sentence index max = count − 1). An out-of-range or out-of-order answer then goes through `runLlm`'s existing repair retry.
- **Pass 3 lens:** until the style profile exists (Phase 4), pass 3 is a Shorts-native lens: hook in 3 s, standalone, quotable. Phase 4 swaps in "your channel".
- **LLM plumbing:**
  - Prompts are `llm/prompts/*.md` with `{placeholders}`, and `renderPrompt()` throws if a placeholder is missing (`.claude/rules/llm.md`).
  - `runLlm` gets an optional `logPath`, which writes the raw stream to `jobs/<id>/logs/<step>.jsonl`. That serves debugging and recording fixtures.
  - Model and effort are constants per step (opus/high) until the Settings screen exists.
- **Eval:**
  - `eval/set.json` lists episodes: `{ id, url, clips: [official Short URLs] }`.
  - `pnpm eval` does three things:
    1. runs every episode through `rank` (the cache makes a rerun with unchanged prompts free);
    2. runs each official clip through fetch → audio → transcribe as its own job, so it's cached and uses the same ASR;
    3. matches the clips to the episode and scores them.
  - **Matching** (pure `eval/match.ts`):
    - Normalized word 4-grams give anchor hits in the episode words, and runs of hits become episode word ranges. That handles cuts and teasers.
    - A clip is unmatched if coverage is < 50%.
  - **Hit:** overlap ≥ 50% of the official clip **and** ≥ 25% of the candidate.
  - **Metrics:**
    - recall over all merged candidates (discovery);
    - recall@5 and @8 after ranking (ranking agreement);
    - MRR;
    - recall per lens.
  - The report goes to `eval/reports/<date>.md` and a summary is printed.
- **Amendment (2026-09-27): your ratings are the primary eval signal.** Videos with official Shorts cut from them were hard to find, so:
  - `eval/set.json` lists videos. The official `clips` list is optional and stays as a second signal.
  - `pnpm eval` runs each video through `rank`, plus a `previews` step: a plain 16:9, 720p ffmpeg cut of each merged candidate (its spans padded by 0.25 s).
  - `pnpm eval judge` serves a local page (node:http on 127.0.0.1, no dependencies) with the previews **in time order, without scores**, so the ranking can't bias you. Good / OK / Bad plus a note are saved to `eval/judgments/<id>.json`.
  - Ratings are stored by **time span**, not candidate id. A new candidate covering the same moment (overlap ≥ 75% of the longer one) inherits the rating, so after a prompt change you only rate what is new.
  - The report shows:
    - top 5 and top 8 quality (Good = 1, OK = ½);
    - ranking agreement (the share of differently rated pairs that the ranking orders like you do);
    - quality per lens;
    - rated / total.
- **Claude usage:** ~3 discover + 4–8 rank calls per episode, all Opus. The first eval of 3 episodes is ≈ 30 calls. Reruns cost only the steps whose prompts changed.

## Files to touch
- **Existing:**
  - `core/src/pipeline.ts` (append steps), `core/src/llm/{index,claude-cli}.ts` (`logPath`), `core/src/index.ts`
  - `daemon/src/cli.ts` (print the top candidates), root `package.json` (`eval` script)
  - `fixtures/llm/README.md`, product-plan §6 S5 (the pass 3 lens note), `docs/PROGRESS.md`
- **New:**
  - `shared/src/moments.ts`: metadata, candidates, merged, ranking, pair verdicts, eval set
  - `core/src/moments/{tagged-transcript,merge,tournament,seeded-random}.ts`
  - `core/src/steps/{metadata,discover,merge,rank}.ts`
  - `core/src/llm/prompts.ts` + `prompts/{discover-system,discover-story,discover-emotion,discover-shorts,rank-system,rank}.md`
  - `core/src/eval/{match,score,report}.ts`, `daemon/src/eval.ts`, `eval/set.json`
  - Tests next to each file

## Tests to write
- **Tagged transcript:** each tag appears when its threshold is met and not below it; speaker names are used when known.
- **Discover:** an out-of-range sentence index triggers the repair retry. Speaker names from the story pass are saved.
- **Merge:**
  - overlapping candidates from 2 passes become one, with the bonus and both reasons;
  - candidates overlapping < 50% stay separate;
  - each filter drops its case;
  - output is capped at 16 and is deterministic.
- **Tournament:**
  - no rematches, and an odd count gets a bye;
  - the same seed gives the same pairs and A/B order;
  - a reversed disagreement is a tie;
  - the order is by points, then by merge score.
- **Rank step (replayed answers):**
  - maps "A"/"B" back to the right candidate when the order was swapped. This catches position-bias bugs.
  - re-asks only the close pairs.
- **Prompts:** a missing placeholder throws, and a prompt edit changes the step fingerprint.
- **Match:**
  - finds a contiguous clip, a clip with an internal cut, and a teaser-first clip;
  - ignores case, punctuation and small ASR differences;
  - rejects a clip from another episode.
- **Score:** recall@N, MRR and per-lens recall on a hand-built case.
- **Fixtures:** `fixtures/llm/discover-story.<case>.json` and `rank.<case>.json`, trimmed from the first real eval run (only the `structured_output`).

## Out of scope
- the "your channel" lens and analytics examples (Phases 4 and 8);
- the judge pass rate (Phase 5);
- EDL and render (Phase 3);
- the `llm_calls` DB table and the daemon queue (Phases 6/7);
- automatic discovery of official clips from a channel listing;
- chunking transcripts over 2.5 h: a 3 h episode is ≈ 75K tokens, which fits, so we add chunking only if the eval shows quality dropping on long episodes.

## New dependencies
None. The seeded RNG is a 6-line mulberry32. Matching and the tournament are plain TypeScript.
